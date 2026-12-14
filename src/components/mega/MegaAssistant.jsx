import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X, Send, ArrowUpRight, RotateCcw, Moon } from 'lucide-react';
import MegaRobot from './MegaRobot';
import { MEGA_EXPRESSIONS } from './megaExpressions';
import { apiGetMegaStatus, apiSendMegaChat } from '../../utils/api';
import systemIcon from '../../assets/favicon.png';
import './MegaAssistant.css';

const SLEEP_AFTER_MS = 3 * 60 * 1000; // 3 minutos sem atividade do mouse/teclado
const HYDRATION_MIN_INTERVAL_MS = 45 * 60 * 1000; // 45 min (recomendação real: ~200-250ml a cada 45-55 min)
const HYDRATION_JITTER_MS = 10 * 60 * 1000; // +0 a 10 min para parecer natural e orgânico
const HYDRATION_ACTIVE_WINDOW_MS = 10 * 60 * 1000; // só lembra se o colaborador esteve ativo nos últimos 10 min

function pickHydrationMessage(name) {
  const who = name || 'amigo(a)';
  const hour = new Date().getHours();

  const pool = [
    {
      expr: 'love',
      text: `☕💧 ${who}, que tal levantar-se um pouco, esticar o corpo e beber um pouco de água ou café?`,
    },
    {
      expr: 'idea',
      text: `💧☕ Lembrete amigo da Mega: levante-se um pouquinho e aproveite para beber um pouco de água ou café, ${who}!`,
    },
    {
      expr: 'cheer',
      text: `☕💧 Pausa saudável, ${who}! Levante-se um instante para movimentar as pernas e tomar uma água ou um cafezinho!`,
    },
  ];

  if (hour >= 6 && hour < 12) {
    pool.push({
      expr: 'hello',
      text: `☕💧 Bom ritmo de manhã, ${who}! Levante-se um pouco para alongar e beber um pouco de água ou um café fresquinho!`,
    });
  } else if (hour >= 12 && hour < 18) {
    pool.push(
      {
        expr: 'love',
        text: `💧☕ ${who}, hora de renovar o foco! Levante-se um pouco, respire e beba um pouco de água ou café!`,
      },
      {
        expr: 'idea',
        text: `☕💧 Pausa rápida da tarde, ${who}: levante-se um pouquinho da cadeira e tome uma água gelada ou um cafezinho!`,
      }
    );
  } else {
    pool.push({
      expr: 'love',
      text: `💧☕ Firme no turno, ${who}! Levante-se um pouquinho para aliviar a postura e beber um pouco de água ou café.`,
    });
  }

  return pool[Math.floor(Math.random() * pool.length)];
}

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
  placement = 'floating',
  avatarModel = 'model1',
  activeTab = 'map',
  onNavigateTab = null,
  onNewMission = null,
  open: controlledOpen,
  onOpenChange = null,
  messages: controlledMessages,
  onMessagesChange = null,
  standbyMode = false,
  onRestInHeader = null,
  onWakeFromStandby = null,
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = useCallback(
    (next) => {
      const val = typeof next === 'function' ? next(open) : next;
      if (onOpenChange) onOpenChange(val);
      else setInternalOpen(val);
    },
    [open, onOpenChange]
  );

  const [expression, setExpression] = useState(standbyMode ? 'ok' : 'hello');
  const [bubble, setBubble] = useState('');
  const [bubbleKind, setBubbleKind] = useState('default'); // 'default' | 'hydration' | 'hydration-ack'
  const [isCompactMobile, setIsCompactMobile] = useState(detectCompactMobile);

  const [internalMessages, setInternalMessages] = useState([]);
  const messages = controlledMessages !== undefined ? controlledMessages : internalMessages;
  const setMessages = useCallback(
    (updater) => {
      if (onMessagesChange) onMessagesChange(updater);
      else setInternalMessages(updater);
    },
    [onMessagesChange]
  );

  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [status, setStatus] = useState({ loaded: false, online: true, configured: true, usedToday: 0, dailyLimit: 0 });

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

  // Garante apenas 1 instância ativa: header apenas no desktop; floating funciona no desktop e mobile/APK
  const shouldRender =
    Boolean(currentUser) &&
    (placement === 'header' ? !isCompactMobile : placement === 'floating-mobile' ? isCompactMobile : true);

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  const showExpression = useCallback((id, ms = 4500, text = '', kind = 'default') => {
    clearTimers();
    const safeId = MEGA_EXPRESSIONS[id] ? id : 'idle';
    setExpression(safeId);
    setBubble(text);
    setBubbleKind(text ? kind : 'default');
    if (ms > 0) {
      timers.current.push(
        setTimeout(() => {
          setExpression('idle');
          setBubble('');
          setBubbleKind('default');
        }, ms)
      );
    }
  }, []);

  // Saudação inicial (acordada em ambas as posições; só dorme se offline ou após 3 min de inatividade)
  useEffect(() => {
    if (!shouldRender) return undefined;
    if (standbyMode) {
      showExpression('ok', 4200, 'Fico por aqui em cima! Clique quando precisar.');
      return () => {
        clearTimers();
      };
    }
    const t = setTimeout(() => {
      if (status.loaded && !status.online) {
        showExpression('sleep', 0);
      } else {
        showExpression('hello', 5500, userName ? `Oi, ${userName}! Eu sou a Mega.` : 'Oi! Eu sou a Mega.');
      }
    }, 150);
    return () => {
      clearTimeout(t);
      clearTimers();
    };
  }, [shouldRender, standbyMode, userName, showExpression]);

  // Verifica status inicial ao montar e revalida ao abrir quando estiver descansando
  useEffect(() => {
    if (!shouldRender) return undefined;
    if (status.loaded && (!open || status.online)) return undefined;
    let cancelled = false;
    apiGetMegaStatus()
      .then((res) => {
        if (cancelled) return;
        const isOnline = Boolean(res && res.success && res.configured);
        setStatus({
          loaded: true,
          online: isOnline,
          configured: Boolean(res && res.success ? res.configured : false),
          usedToday: Number(res?.usedToday || 0),
          dailyLimit: Number(res?.dailyLimit || 0),
        });
        if (!isOnline) {
          showExpression('sleep', 0);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setStatus((prev) => ({ ...prev, loaded: true, online: false }));
        showExpression('sleep', 0);
      });
    return () => {
      cancelled = true;
    };
  }, [shouldRender, open, status.loaded, status.online, showExpression]);

  // Dorme após 3 minutos sem atividade do mouse/teclado (em qualquer posição) e acorda ao movimentar
  useEffect(() => {
    if (!shouldRender) return undefined;
    const onActivity = () => {
      lastActivity.current = Date.now();
      if (!status.online) return;
      setExpression((cur) => (cur === 'sleep' ? 'alert' : cur));
    };
    const wake = setInterval(() => {
      setExpression((cur) => {
        if (!status.online) return 'sleep';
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
  }, [open, isSending, shouldRender, status.online]);

  // Lembrete periódico e realista de hidratação (a cada ~45 a 55 min de trabalho ativo)
  const hydrationStorageKey = useMemo(
    () => `gestormf_mega_hydration_${currentUser?.id || currentUser?.username || 'default'}`,
    [currentUser?.id, currentUser?.username]
  );

  const nextHydrationIntervalRef = useRef(
    HYDRATION_MIN_INTERVAL_MS + Math.floor(Math.random() * HYDRATION_JITTER_MS)
  );
  const mountedAtRef = useRef(Date.now());

  const recordHydrationTimestamp = useCallback(() => {
    const now = Date.now();
    nextHydrationIntervalRef.current =
      HYDRATION_MIN_INTERVAL_MS + Math.floor(Math.random() * HYDRATION_JITTER_MS);
    try {
      localStorage.setItem(hydrationStorageKey, String(now));
    } catch {}
  }, [hydrationStorageKey]);

  const handleAcknowledgeHydration = useCallback(() => {
    recordHydrationTimestamp();
    const praise = userName
      ? `Boa, ${userName}! Pausa feita e energia renovada! 💙`
      : 'Boa! Pausa feita e energia renovada! 💙';
    showExpression('cheer', 3800, praise, 'hydration-ack');
  }, [recordHydrationTimestamp, showExpression, userName]);

  useEffect(() => {
    if (!shouldRender) return undefined;

    // Se nunca teve registro salvo neste navegador, inicia a contagem a partir do início deste turno
    try {
      const existing = Number(localStorage.getItem(hydrationStorageKey) || 0);
      if (!existing || Number.isNaN(existing)) {
        localStorage.setItem(hydrationStorageKey, String(Date.now()));
      }
    } catch {}

    const checkHydration = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (open || isSending) return;
      // Evita sobrepor a saudação inicial logo nos primeiros 25 segundos após abrir o sistema
      if (Date.now() - mountedAtRef.current < 25000) return;
      // Só lembra se o colaborador esteve ativo recentemente na estação/celular
      if (Date.now() - lastActivity.current > HYDRATION_ACTIVE_WINDOW_MS) return;
      // Respeita horário humano (06h às 23h)
      const hr = new Date().getHours();
      if (hr < 6 || hr >= 23) return;

      let lastAt = 0;
      try {
        lastAt = Number(localStorage.getItem(hydrationStorageKey) || 0);
      } catch {}

      if (Date.now() - lastAt >= nextHydrationIntervalRef.current) {
        recordHydrationTimestamp();
        const picked = pickHydrationMessage(userName);
        showExpression(picked.expr, 15000, picked.text, 'hydration');
      }
    };

    const interval = setInterval(checkHydration, 30000);
    return () => clearInterval(interval);
  }, [shouldRender, open, isSending, hydrationStorageKey, userName, recordHydrationTimestamp, showExpression]);

  // Volta ao normal depois de acordar
  useEffect(() => {
    if (!shouldRender) return undefined;
    if (!status.online) return undefined;
    if (expression === 'alert' && !bubble && !open) {
      const t = setTimeout(() => setExpression('idle'), 1800);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [expression, bubble, open, shouldRender, status.online]);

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
          const isOfflineReply = res.configured === false || Boolean(res.aiError) || Boolean(res.limitReached);
          const megaMsg = {
            id: `m-${Date.now()}`,
            role: 'model',
            text: res.reply,
            actions: Array.isArray(res.actions) ? res.actions : [],
          };
          setMessages((prev) => [...prev, megaMsg]);
          setStatus((prev) => ({
            ...prev,
            loaded: true,
            online: !isOfflineReply,
            configured: typeof res.configured === 'boolean' ? res.configured : prev.configured,
            usedToday: res.usedToday ?? prev.usedToday,
            dailyLimit: res.dailyLimit ?? prev.dailyLimit,
          }));
          if (isOfflineReply) {
            showExpression('sleep', 0);
          } else {
            showExpression(res.expression || 'ok', 7000);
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
          setStatus((prev) => ({ ...prev, loaded: true, online: false }));
          showExpression('sleep', 0);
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
        setStatus((prev) => ({ ...prev, loaded: true, online: false }));
        showExpression('sleep', 0);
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
    if (standbyMode && typeof onWakeFromStandby === 'function') {
      onWakeFromStandby();
      return;
    }
    setOpen((v) => {
      const next = !v;
      if (!status.online) showExpression('sleep', 0);
      else if (next) showExpression('hello', 3500);
      else showExpression('ok', 2500);
      return next;
    });
  };

  return (
    <div className={`mega-assistant ${isHeader ? 'is-header' : 'is-floating'} ${standbyMode ? 'is-standby' : ''} ${open ? 'is-open' : ''}`}>
      <button
        type="button"
        className={`mega-fab ${isHeader ? 'is-header' : ''}`}
        onClick={toggle}
        title={standbyMode ? 'Clique para chamar a Mega' : 'Conversar com a Mega'}
        aria-label={standbyMode ? 'Chamar assistente Mega' : 'Abrir assistente Mega'}
      >
        <MegaRobot model={avatarModel} expression={expression} size={isHeader ? 88 : 138} />
      </button>

      {!open && bubble && (
        <div
          className={`mega-tooltip ${isHeader ? 'is-header' : ''} ${
            bubbleKind === 'hydration' || bubbleKind === 'hydration-ack' ? 'is-hydration' : ''
          }`}
        >
          <span className="mega-tooltip-text">{bubble}</span>
          {bubbleKind === 'hydration' && (
            <div className="mega-hydration-actions">
              <button
                type="button"
                className="mega-hydration-ok-btn"
                onClick={handleAcknowledgeHydration}
              >
                ☕💧 Pausa feita!
              </button>
              <button
                type="button"
                className="mega-hydration-close-btn"
                onClick={() => showExpression('idle', 0, '')}
                aria-label="Fechar lembrete"
                title="Fechar"
              >
                ×
              </button>
            </div>
          )}
        </div>
      )}

      {open && !standbyMode && (
        <section className={`mega-panel ${isHeader ? 'is-header' : ''}`} role="dialog" aria-label="Assistente Mega">
          <header className="mega-panel-header">
            <div className="mega-panel-title">
              <img src={systemIcon} alt="MegaGestão" className="mega-panel-brand-icon" />
              <div>
                <strong>Mega</strong>
                <small>Assistente inteligente do Mega Gestão</small>
                {status.loaded && (
                  <span className={`mega-status-dot ${status.online ? 'is-online' : 'is-offline'}`}>
                    {status.online ? 'Trabalhando' : 'Descansando'}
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

          {!isCompactMobile && typeof onRestInHeader === 'function' && (
            <div className="mega-rest-bar">
              <button
                type="button"
                className="mega-rest-btn"
                onClick={onRestInHeader}
                title="Enviar a Mega para descansar em standby na barra superior"
              >
                <Moon size={13} />
                <span>Está tudo bem, pode descansar</span>
              </button>
            </div>
          )}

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
