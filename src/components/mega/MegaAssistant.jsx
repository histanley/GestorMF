import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X, Sparkles, Send, ArrowUpRight, RotateCcw } from 'lucide-react';
import MegaRobot from './MegaRobot';
import { MEGA_EXPRESSIONS } from './megaExpressions';
import { apiGetMegaStatus, apiSendMegaChat } from '../../utils/api';
import './MegaAssistant.css';

const SLEEP_AFTER_MS = 90 * 1000;

function firstName(user) {
  const n = String(user?.name || '').trim();
  return n ? n.split(/\s+/)[0] : '';
}

function detectCompactMobile() {
  if (typeof window === 'undefined') return false;
  return (
    window.innerWidth <= 900 ||
    document.body.classList.contains('is-mobile-device') ||
    document.body.classList.contains('is-native-app')
  );
}

function renderFormattedText(text) {
  const str = String(text || '');
  const parts = str.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function getContextualSuggestions(activeTab, role) {
  const r = String(role || 'USER').toUpperCase();
  const isManager = r === 'ADMIN' || r === 'MANAGER';

  if (!isManager) {
    return [
      'Quais são minhas próximas missões?',
      'Meus vales deste mês',
      'Como solicito hora extra?',
      'Como faço check-in no local?',
    ];
  }

  switch (activeTab) {
    case 'rentals':
      return [
        'Quais aluguéis estão atrasados ou vencem hoje?',
        'Quais reservas futuras temos?',
        'Temos comunicador Hollyland disponível?',
      ];
    case 'vehicles':
      return [
        'Como está a frota hoje?',
        'Qual viatura está livre hoje?',
        'Quais missões saem hoje?',
      ];
    case 'megaprint':
      return [
        'Resumo da Mega Print hoje',
        'Tem alguma entrega atrasada na Mega Print?',
        'Quantos orçamentos estão pendentes?',
      ];
    case 'admin':
      return [
        'O que tenho pendente para aprovar hoje?',
        'Quais aluguéis estão atrasados?',
        'Resumo das missões de hoje',
      ];
    default:
      return [
        'O que tenho pendente hoje?',
        'Quais são as missões de hoje?',
        'Como está a frota e os aluguéis?',
        'Resumo da Mega Print',
      ];
  }
}

export default function MegaAssistant({
  currentUser,
  placement = 'header',
  avatarModel = 'model1',
  activeTab = 'map',
  onNavigateTab = null,
  onNewMission = null,
}) {
  const [open, setOpen] = useState(false);
  const [expression, setExpression] = useState('hello');
  const [bubble, setBubble] = useState('');
  const [isCompactMobile, setIsCompactMobile] = useState(detectCompactMobile);

  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [status, setStatus] = useState({ loaded: false, configured: true, usedToday: 0, dailyLimit: 0 });

  const lastActivity = useRef(0);
  const timers = useRef([]);
  const bodyRef = useRef(null);
  const inputRef = useRef(null);

  const userName = firstName(currentUser);
  const userRole = String(currentUser?.role || 'USER').toUpperCase();
  const isAdmin = userRole === 'ADMIN';

  useEffect(() => {
    lastActivity.current = Date.now();
    const onResize = () => setIsCompactMobile(detectCompactMobile());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Garante apenas 1 instância ativa: header no desktop, floating no mobile/APK
  const shouldRender =
    Boolean(currentUser) &&
    (placement === 'floating-mobile' ? isCompactMobile : placement === 'header' ? !isCompactMobile : true);

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  const showExpression = useCallback((id, ms = 4500, text = '') => {
    clearTimers();
    const safeId = MEGA_EXPRESSIONS[id] ? id : 'idle';
    setExpression(safeId);
    setBubble(text);
    if (ms > 0) {
      timers.current.push(
        setTimeout(() => {
          setExpression('idle');
          setBubble('');
        }, ms)
      );
    }
  }, []);

  // Saudação inicial
  useEffect(() => {
    if (!shouldRender) return undefined;
    const t = setTimeout(() => {
      showExpression('hello', 5500, userName ? `Oi, ${userName}! Eu sou a Mega.` : 'Oi! Eu sou a Mega.');
    }, 150);
    return () => {
      clearTimeout(t);
      clearTimers();
    };
  }, [shouldRender, userName, showExpression]);

  // Dorme após inatividade e acorda ao movimentar
  useEffect(() => {
    if (!shouldRender) return undefined;
    const onActivity = () => {
      lastActivity.current = Date.now();
      setExpression((cur) => (cur === 'sleep' ? 'alert' : cur));
    };
    const wake = setInterval(() => {
      setExpression((cur) => {
        if (cur === 'idle' && !open && !isSending && Date.now() - lastActivity.current > SLEEP_AFTER_MS) {
          return 'sleep';
        }
        return cur;
      });
    }, 5000);
    window.addEventListener('pointermove', onActivity, { passive: true });
    window.addEventListener('keydown', onActivity);
    return () => {
      clearInterval(wake);
      window.removeEventListener('pointermove', onActivity);
      window.removeEventListener('keydown', onActivity);
    };
  }, [open, isSending, shouldRender]);

  // Volta ao normal depois de acordar
  useEffect(() => {
    if (!shouldRender) return undefined;
    if (expression === 'alert' && !bubble && !open) {
      const t = setTimeout(() => setExpression('idle'), 1800);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [expression, bubble, open, shouldRender]);

  // Consulta status do backend ao abrir pela primeira vez
  useEffect(() => {
    if (!open || !shouldRender || status.loaded) return;
    let cancelled = false;
    apiGetMegaStatus().then((res) => {
      if (cancelled) return;
      if (res && res.success) {
        setStatus({
          loaded: true,
          configured: Boolean(res.configured),
          usedToday: Number(res.usedToday || 0),
          dailyLimit: Number(res.dailyLimit || 0),
        });
      } else {
        setStatus((prev) => ({ ...prev, loaded: true }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, shouldRender, status.loaded]);

  // Auto-scroll e foco no input quando abrir ou chegar mensagem
  useEffect(() => {
    if (!open) return;
    if (bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [open, messages, isSending]);

  useEffect(() => {
    if (open && inputRef.current) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open]);

  const suggestions = useMemo(() => getContextualSuggestions(activeTab, userRole), [activeTab, userRole]);

  const handleSend = useCallback(
    async (overrideText) => {
      const text = String(overrideText !== undefined ? overrideText : inputText).trim();
      if (!text || isSending) return;

      const userMsg = { id: `u-${Date.now()}`, role: 'user', text };
      const historyPayload = messages
        .slice(-12)
        .map((m) => ({ role: m.role === 'user' ? 'user' : 'model', text: m.text }));

      setMessages((prev) => [...prev, userMsg]);
      setInputText('');
      setIsSending(true);
      showExpression('thinking', 0);

      try {
        const res = await apiSendMegaChat({
          message: text,
          history: historyPayload,
          context: { activeTab },
        });

        if (res && res.success && res.reply) {
          const megaMsg = {
            id: `m-${Date.now()}`,
            role: 'model',
            text: res.reply,
            actions: Array.isArray(res.actions) ? res.actions : [],
          };
          setMessages((prev) => [...prev, megaMsg]);
          showExpression(res.expression || 'ok', 7000);
          if (typeof res.configured === 'boolean') {
            setStatus((prev) => ({
              ...prev,
              loaded: true,
              configured: res.configured,
              usedToday: res.usedToday ?? prev.usedToday,
              dailyLimit: res.dailyLimit ?? prev.dailyLimit,
            }));
          }
        } else {
          setMessages((prev) => [
            ...prev,
            {
              id: `e-${Date.now()}`,
              role: 'model',
              text: res?.error || 'Não consegui falar com o servidor agora. Tente novamente em instantes.',
              actions: [],
            },
          ]);
          showExpression('sad', 5000);
        }
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'model',
            text: 'Ops, houve uma falha de conexão. Tente novamente em alguns segundos.',
            actions: [],
          },
        ]);
        showExpression('sad', 5000);
      } finally {
        setIsSending(false);
      }
    },
    [inputText, isSending, messages, activeTab, showExpression]
  );

  const handleActionClick = (action) => {
    if (!action) return;
    if (action.type === 'new_mission' && typeof onNewMission === 'function') {
      onNewMission();
      showExpression('ok', 2500);
      setOpen(false);
      return;
    }
    if (action.type === 'navigate' && action.target && typeof onNavigateTab === 'function') {
      onNavigateTab(action.target);
      showExpression('ok', 2500);
      if (isCompactMobile) setOpen(false);
    }
  };

  const handleClearChat = () => {
    setMessages([]);
    showExpression('hello', 3000);
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    handleSend();
  };

  if (!shouldRender) return null;

  const isHeader = placement === 'header';

  const toggle = () => {
    setOpen((v) => {
      const next = !v;
      if (next) showExpression('hello', 3500);
      else showExpression('ok', 2500);
      return next;
    });
  };

  return (
    <div className={`mega-assistant ${isHeader ? 'is-header' : 'is-floating'} ${open ? 'is-open' : ''}`}>
      <button
        type="button"
        className={`mega-fab ${isHeader ? 'is-header' : ''}`}
        onClick={toggle}
        aria-label="Abrir assistente Mega"
      >
        <MegaRobot model={avatarModel} expression={expression} size={isHeader ? 88 : 138} />
      </button>

      {!open && bubble && <div className={`mega-tooltip ${isHeader ? 'is-header' : ''}`}>{bubble}</div>}

      {open && (
        <section className={`mega-panel ${isHeader ? 'is-header' : ''}`} role="dialog" aria-label="Assistente Mega">
          <header className="mega-panel-header">
            <div className="mega-panel-title">
              <Sparkles size={15} />
              <div>
                <strong>Mega</strong>
                <small>Assistente inteligente do Mega Gestão</small>
                {status.loaded && (
                  <span className={`mega-status-dot ${status.configured ? 'is-online' : 'is-offline'}`}>
                    {status.configured ? 'Conectada • Gemini' : 'Aguardando chave API'}
                  </span>
                )}
              </div>
            </div>
            <div className="mega-panel-header-actions">
              {messages.length > 0 && (
                <button
                  type="button"
                  className="mega-panel-icon-btn"
                  onClick={handleClearChat}
                  title="Limpar conversa"
                  aria-label="Limpar conversa"
                >
                  <RotateCcw size={14} />
                </button>
              )}
              <button type="button" className="mega-panel-close" onClick={toggle} aria-label="Fechar Mega">
                <X size={16} />
              </button>
            </div>
          </header>

          <div className="mega-panel-body" ref={bodyRef}>
            <div className="mega-msg-row is-mega">
              <div className="mega-msg is-mega">
                Oi{userName ? `, ${userName}` : ''}! Eu sou a <strong>Mega</strong>. Posso consultar missões, pendências,
                frota, aluguéis, Mega Print e tirar dúvidas sobre qualquer tela do sistema. Como posso ajudar agora?
              </div>
            </div>

            {status.loaded && !status.configured && (
              <div className="mega-setup-banner">
                ⚙️ <strong>Chave Gemini pendente no servidor:</strong>{' '}
                {isAdmin
                  ? "adicione 'gemini_api_key' no arquivo gestormf-secrets.php do servidor para ativar as respostas da IA."
                  : 'o administrador ainda precisa ativar a chave da IA no servidor.'}
              </div>
            )}

            {messages.length === 0 && (
              <div className="mega-suggestions-block">
                <span className="mega-suggestions-label">Sugestões rápidas</span>
                <div className="mega-suggestions-grid">
                  {suggestions.map((q) => (
                    <button
                      key={q}
                      type="button"
                      className="mega-suggestion-chip"
                      disabled={isSending}
                      onClick={() => handleSend(q)}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div key={msg.id} className={`mega-msg-row ${msg.role === 'user' ? 'is-user' : 'is-mega'}`}>
                <div className={`mega-msg ${msg.role === 'user' ? 'is-user' : 'is-mega'}`}>
                  {renderFormattedText(msg.text)}
                </div>
                {msg.actions && msg.actions.length > 0 && (
                  <div className="mega-msg-actions">
                    {msg.actions.map((act, i) => (
                      <button
                        key={`${msg.id}-act-${i}`}
                        type="button"
                        className="mega-action-btn"
                        onClick={() => handleActionClick(act)}
                      >
                        <span>{act.label}</span>
                        <ArrowUpRight size={13} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {isSending && (
              <div className="mega-msg-row is-mega">
                <div className="mega-msg is-mega mega-typing">
                  <span>Mega está consultando</span>
                  <span className="mega-typing-dots" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                </div>
              </div>
            )}
          </div>

          <form className="mega-panel-footer" onSubmit={handleFormSubmit}>
            <input
              ref={inputRef}
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              disabled={isSending}
              placeholder="Pergunte qualquer coisa sobre o sistema…"
              maxLength={2000}
            />
            <button type="submit" disabled={isSending || !inputText.trim()} aria-label="Enviar">
              <Send size={15} />
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
