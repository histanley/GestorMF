import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, Sparkles, Send } from 'lucide-react';
import MegaRobot from './MegaRobot';
import { MEGA_EXPRESSIONS } from './megaExpressions';

const SLEEP_AFTER_MS = 90 * 1000;

function firstName(user) {
  const n = String(user?.name || '').trim();
  return n ? n.split(/\s+/)[0] : '';
}

export default function MegaAssistant({ currentUser }) {
  const [open, setOpen] = useState(false);
  const [expression, setExpression] = useState('hello');
  const [bubble, setBubble] = useState('');
  const lastActivity = useRef(Date.now());
  const timers = useRef([]);

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  const showExpression = useCallback((id, ms = 4500, text = '') => {
    clearTimers();
    setExpression(id);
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
    if (!currentUser) return undefined;
    const name = firstName(currentUser);
    showExpression('hello', 5500, name ? `Oi, ${name}! Eu sou a Mega.` : 'Oi! Eu sou a Mega.');
    return clearTimers;
  }, [currentUser?.id, showExpression]);

  // Dorme após inatividade e acorda ao movimentar
  useEffect(() => {
    const onActivity = () => {
      lastActivity.current = Date.now();
      setExpression((cur) => (cur === 'sleep' ? 'alert' : cur));
    };
    const wake = setInterval(() => {
      setExpression((cur) => {
        if (cur === 'idle' && !open && Date.now() - lastActivity.current > SLEEP_AFTER_MS) return 'sleep';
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
  }, [open]);

  // Volta ao normal depois de acordar
  useEffect(() => {
    if (expression === 'alert' && !bubble) {
      const t = setTimeout(() => setExpression('idle'), 1800);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [expression, bubble]);

  if (!currentUser) return null;

  const toggle = () => {
    setOpen((v) => {
      const next = !v;
      if (next) showExpression('hello', 3500);
      else showExpression('ok', 2500);
      return next;
    });
  };

  const gallery = Object.entries(MEGA_EXPRESSIONS);

  return (
    <div className={`mega-assistant ${open ? 'is-open' : ''}`}>
      {open && (
        <section className="mega-panel" role="dialog" aria-label="Assistente Mega">
          <header className="mega-panel-header">
            <div className="mega-panel-title">
              <Sparkles size={15} />
              <div>
                <strong>Mega</strong>
                <small>Assistente inteligente do Mega Gestão</small>
              </div>
            </div>
            <button type="button" className="mega-panel-close" onClick={toggle} aria-label="Fechar Mega">
              <X size={16} />
            </button>
          </header>

          <div className="mega-panel-body">
            <div className="mega-msg">
              Oi{firstName(currentUser) ? `, ${firstName(currentUser)}` : ''}! Eu sou a <strong>Mega</strong>. Em breve vou
              tirar dúvidas, orientar você nas tarefas e avisar quando algo precisar de atenção.
            </div>

            <div className="mega-proto-note">
              🧪 <strong>Protótipo visual</strong> — a inteligência ainda não está conectada. Clique nas expressões abaixo
              para ver a Mega em ação.
            </div>

            <div className="mega-gallery">
              {gallery.map(([id, def]) => (
                <button
                  key={id}
                  type="button"
                  className={`mega-chip ${expression === id ? 'active' : ''}`}
                  onClick={() => showExpression(id, 6000)}
                >
                  {def.label}
                </button>
              ))}
            </div>
          </div>

          <footer className="mega-panel-footer">
            <input type="text" disabled placeholder="Em breve: pergunte qualquer coisa sobre o sistema…" />
            <button type="button" disabled aria-label="Enviar">
              <Send size={15} />
            </button>
          </footer>
        </section>
      )}

      {!open && bubble && <div className="mega-tooltip">{bubble}</div>}

      <button type="button" className="mega-fab" onClick={toggle} aria-label="Abrir assistente Mega">
        <MegaRobot expression={expression} size={168} />
      </button>
    </div>
  );
}
