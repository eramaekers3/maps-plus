import { Icon, maneuverIcon } from '../components/ui.jsx';
import { clock, dur, miles } from '../lib/format.js';
import { KINDS } from './StopsPanel.jsx';

export function ManeuverBanner({ step, metersTo }) {
  if (!step) return null;
  return (
    <div className="maneuver swap-step">
      <span className="mi"><Icon name={maneuverIcon(step.maneuver)} size={30} /></span>
      <div className="grow">
        <div className="md">{miles(Math.max(0, metersTo))}</div>
        <div className="mt">{step.msg}</div>
      </div>
    </div>
  );
}

export function Suggestion({ s, onAccept, onDismiss }) {
  if (!s) return null;
  return (
    <div className="suggest glass" role="alert">
      <div className="st">
        <Icon name={s.kind === 'weather' ? 'weather' : 'bolt'} size={24} />
        <div className="grow">
          <b>{s.title}</b>
          <p>{s.detail}</p>
        </div>
      </div>
      <div className="row-btns">
        <button className="btn ghost" onClick={onDismiss}>Keep route</button>
        <button className="btn" onClick={onAccept}>Switch</button>
      </div>
    </div>
  );
}

export default function DrivePanel({ remaining, meters, dest, ahead, checking, lastCheck, sound, onSound, onEnd, onQuick, onStops, onApple }) {
  const eta = Date.now() + remaining * 1000;
  return (
    <div className="panel">
      <div className="drive-head">
        <div className="eta">
          <b>{clock(eta)}</b>
          <small>
            {dur(remaining)} · {miles(meters)}
          </small>
        </div>
        <button className="btn end" onClick={onEnd}>End</button>
      </div>
      {ahead && (
        <div className={`ahead ${ahead.tone}`}>
          <Icon name={ahead.tone === 'good' ? 'check' : 'alert'} size={18} />
          <span className="grow">{ahead.text}</span>
          {checking && <span className="spinner" />}
        </div>
      )}
      <div className="actions">
        {KINDS.map((k) => (
          <button key={k.id} className="act" onClick={() => onQuick(k.id)}>
            <span style={{ fontSize: 22, lineHeight: 1 }}>{k.glyph}</span>
            <span>{k.name}</span>
          </button>
        ))}
        <button className="act" onClick={onStops}>
          <Icon name="settings" size={22} />
          <span>More</span>
        </button>
      </div>
      <div className="list">
        <div className="row">
          <span className="ri acc"><Icon name="flag" size={18} /></span>
          <span className="rt">
            <b>{dest ? dest.name : 'Destination'}</b>
            <small>{lastCheck ? `Traffic and weather checked ${clock(lastCheck)}` : 'Watching traffic and weather ahead'}</small>
          </span>
        </div>
        <button className="row" onClick={onSound}>
          <span className="ri"><Icon name={sound === 'off' ? 'mute' : 'volume'} size={18} /></span>
          <span className="rt">
            <b>Turn alerts: {sound === 'chime' ? 'Chimes' : sound === 'voice' ? 'Voice' : 'Off'}</b>
            <small>{sound === 'chime' ? 'Soft tones that play over your music' : sound === 'voice' ? 'Spoken, but pauses your music while talking' : 'Silent, watch the banner'}</small>
          </span>
        </button>
        <button className="row" onClick={onApple}>
          <span className="ri"><Icon name="share" size={18} /></span>
          <span className="rt"><b>Open in Apple Maps</b><small>For turn-by-turn with the screen off</small></span>
        </button>
      </div>
    </div>
  );
}
