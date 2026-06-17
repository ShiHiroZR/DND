import { useState, useEffect, useRef } from 'react';
import './App.css';

const API_BASE = 'http://localhost:3001/api';

const CLASS_CONFIG = {
  Fighter: { hitDie: 10, desc: 'Petarung tangguh bersenjatakan pedang panjang dan baju besi tebal.' },
  Wizard:  { hitDie: 6,  desc: 'Penyihir mistik pengendali energi magis dan buku mantra kuno.' },
  Rogue:   { hitDie: 8,  desc: 'Pencuri ulung yang lincah dengan belati dan peralatan pencopet.' },
  Cleric:  { hitDie: 8,  desc: 'Pendeta suci penyembuh luka dengan gada dan simbol dewa.' },
};

function rollD6() {
  return Math.floor(Math.random() * 6) + 1;
}

function generateStat() {
  const rolls = [rollD6(), rollD6(), rollD6(), rollD6()];
  rolls.sort((a, b) => a - b);
  return rolls[1] + rolls[2] + rolls[3]; // Drop lowest
}

export default function App() {
  // Screens: 'select' | 'create' | 'game'
  const [screen, setScreen] = useState('select');
  const [characters, setCharacters] = useState([]);
  
  // Active Character
  const [activeChar, setActiveChar] = useState(null);
  const [activeSession, setActiveSession] = useState({ current_scene: '', history_summary: '' });
  const [chatHistory, setChatHistory] = useState([]);
  
  // Character Creation Form
  const [newCharName, setNewCharName] = useState('');
  const [newCharClass, setNewCharClass] = useState('Fighter');
  const [newCharStats, setNewCharStats] = useState({ str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 });
  const [isRollingStats, setIsRollingStats] = useState(false);
  const [hasRolledStats, setHasRolledStats] = useState(false);

  // Play controls
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  
  const chatBottomRef = useRef(null);

  // Load characters list on mount
  useEffect(() => {
    fetchCharacters();
  }, []);

  // Auto scroll chat to bottom
  useEffect(() => {
    if (chatBottomRef.current) {
      chatBottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatHistory, isLoading]);

  const fetchCharacters = async () => {
    try {
      setErrorMsg('');
      const res = await fetch(`${API_BASE}/characters`);
      if (!res.ok) throw new Error('Gagal memuat save slots dari server.');
      const data = await res.json();
      setCharacters(data);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleSelectCharacter = async (id) => {
    try {
      setIsLoading(true);
      setErrorMsg('');
      const res = await fetch(`${API_BASE}/characters/${id}`);
      if (!res.ok) throw new Error('Gagal memuat data karakter.');
      const data = await res.json();
      
      setActiveChar(data.character);
      setActiveSession({
        current_scene: data.current_scene,
        history_summary: data.history_summary
      });
      
      // Seed initial DM scene
      setChatHistory([
        { sender: 'dm', text: data.current_scene }
      ]);
      setScreen('game');
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRollStats = () => {
    setIsRollingStats(true);
    setHasRolledStats(true);
    
    // Simulate dice rolling sound/visual animation
    let counter = 0;
    const interval = setInterval(() => {
      setNewCharStats({
        str: Math.floor(Math.random() * 15) + 3,
        dex: Math.floor(Math.random() * 15) + 3,
        con: Math.floor(Math.random() * 15) + 3,
        int: Math.floor(Math.random() * 15) + 3,
        wis: Math.floor(Math.random() * 15) + 3,
        cha: Math.floor(Math.random() * 15) + 3,
      });
      counter++;
      if (counter > 10) {
        clearInterval(interval);
        // Real stats
        setNewCharStats({
          str: generateStat(),
          dex: generateStat(),
          con: generateStat(),
          int: generateStat(),
          wis: generateStat(),
          cha: generateStat(),
        });
        setIsRollingStats(false);
      }
    }, 80);
  };

  const handleCreateCharacter = async (e) => {
    e.preventDefault();
    if (!newCharName.trim()) {
      setErrorMsg('Nama karakter harus diisi.');
      return;
    }

    try {
      setIsLoading(true);
      setErrorMsg('');
      const body = {
        name: newCharName.trim(),
        class: newCharClass,
        stats: newCharStats
      };

      const res = await fetch(`${API_BASE}/characters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Gagal menyimpan karakter.');
      }

      const data = await res.json();
      setActiveChar(data.character);
      setActiveSession({
        current_scene: data.current_scene,
        history_summary: data.history_summary
      });

      setChatHistory([
        { sender: 'dm', text: data.current_scene }
      ]);
      
      fetchCharacters(); // Refresh background slot list
      setScreen('game');
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendAction = async (e) => {
    e.preventDefault();
    const action = inputValue.trim();
    if (!action || isLoading) return;

    setInputValue('');
    setErrorMsg('');
    setIsLoading(true);

    // Add player message to chat history immediately
    setChatHistory(prev => [...prev, { sender: 'player', text: action }]);

    try {
      const res = await fetch(`${API_BASE}/characters/${activeChar.id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action })
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Server gagal memproses petualangan.');
      }

      // Add DM reply containing narration, dice results, and changes logs
      setChatHistory(prev => [
        ...prev,
        {
          sender: 'dm',
          text: data.narration,
          diceLog: data.dice_roll_log,
          appliedLogs: data.applied_logs
        }
      ]);

      // Update character status and scene session
      setActiveChar(data.updated_state.character);
      setActiveSession({
        current_scene: data.updated_state.current_scene,
        history_summary: data.updated_state.history_summary
      });

    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleExitGame = () => {
    // Clear state and return to select screen
    setActiveChar(null);
    setChatHistory([]);
    setScreen('select');
    fetchCharacters();
  };

  const getModifierString = (val) => {
    const mod = Math.floor((val - 10) / 2);
    return mod >= 0 ? `+${mod}` : `${mod}`;
  };

  return (
    <div className="app-container">
      {/* HEADER */}
      <header className="game-header">
        <h1>⚔️ AI Dungeon Master ⚔️</h1>
        {screen === 'game' && activeChar && (
          <button className="exit-btn" onClick={handleExitGame}>
            🚪 Simpan & Keluar
          </button>
        )}
      </header>

      {/* ERROR BANNER */}
      {errorMsg && (
        <div className="error-banner">
          <span>⚠️ {errorMsg}</span>
          <button onClick={() => setErrorMsg('')}>Tutup</button>
        </div>
      )}

      {/* ── SCREEN 1: SELECT CHARACTER ── */}
      {screen === 'select' && (
        <main className="screen">
          <h2 className="screen-title">Pilih Petualang</h2>
          <div className="character-grid">
            {characters.map((char) => {
              const hpPct = Math.max(0, Math.min(100, (char.hp_current / char.hp_max) * 100));
              return (
                <div key={char.id} className="card">
                  <h3 className="card-title">{char.name}</h3>
                  <div className="card-class">{char.class} Lvl {char.level}</div>
                  
                  <div className="card-hp">
                    <div className="hp-bar-container">
                      <div className="hp-bar" style={{ width: `${hpPct}%` }}></div>
                    </div>
                    <span className="hp-text">HP {char.hp_current}/{char.hp_max}</span>
                  </div>

                  <div className="card-btn" style={{ textAlign: 'center', marginTop: 'auto' }} onClick={() => handleSelectCharacter(char.id)}>
                    Lanjutkan Petualangan ➔
                  </div>
                </div>
              );
            })}
            
            <div className="card new-character-card" onClick={() => {
              setNewCharName('');
              setNewCharClass('Fighter');
              setHasRolledStats(false);
              setScreen('create');
            }}>
              <span className="new-char-icon">✦</span>
              <span className="new-char-text">Buat Karakter Baru</span>
            </div>
          </div>
        </main>
      )}

      {/* ── SCREEN 2: CREATE CHARACTER ── */}
      {screen === 'create' && (
        <main className="screen">
          <h2 className="screen-title">Penciptaan Karakter</h2>
          <form className="create-container" onSubmit={handleCreateCharacter}>
            
            <div className="form-group">
              <label htmlFor="char-name">Nama Pahlawan:</label>
              <input
                id="char-name"
                className="form-input"
                type="text"
                value={newCharName}
                onChange={(e) => setNewCharName(e.target.value)}
                placeholder="Masukkan nama..."
                maxLength="30"
                required
              />
            </div>

            <div className="form-group">
              <label>Pilih Kelas Fantasi:</label>
              <div className="class-options">
                {Object.keys(CLASS_CONFIG).map((cls) => (
                  <div
                    key={cls}
                    className={`class-option ${newCharClass === cls ? 'active' : ''}`}
                    onClick={() => setNewCharClass(cls)}
                  >
                    {cls}
                  </div>
                ))}
              </div>
              <p style={{ fontSize: '0.85rem', color: '#555', marginTop: '0.5rem', fontStyle: 'italic' }}>
                {CLASS_CONFIG[newCharClass].desc} (Hit Die: d{CLASS_CONFIG[newCharClass].hitDie})
              </p>
            </div>

            <div className="stats-container">
              <div className="stats-header">
                <label style={{ fontFamily: 'var(--font-medieval)', fontSize: '1.15rem' }}>Atribut Dasar (4d6 drop lowest):</label>
                <button
                  type="button"
                  className={`roll-btn ${isRollingStats ? 'animating' : ''}`}
                  onClick={handleRollStats}
                  disabled={isRollingStats}
                >
                  🎲 Gulir Dadu
                </button>
              </div>
              <div className="stats-grid">
                {Object.entries(newCharStats).map(([stat, val]) => (
                  <div key={stat} className="stat-box">
                    <span className="stat-name">{stat.toUpperCase()}</span>
                    <span className="stat-value">{val}</span>
                    <span style={{ fontSize: '0.75rem', display: 'block', color: '#aaa' }}>
                      ({getModifierString(val)})
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="btn-group">
              <button className="cancel-btn" type="button" onClick={() => setScreen('select')}>
                Kembali
              </button>
              <button 
                className="create-btn" 
                type="submit" 
                disabled={isLoading || !hasRolledStats || !newCharName.trim()}
              >
                {isLoading ? 'Menulis Takdir...' : 'Mulai Petualangan ⚔️'}
              </button>
            </div>
          </form>
        </main>
      )}

      {/* ── SCREEN 3: GAME PLAY ROOM ── */}
      {screen === 'game' && activeChar && (
        <main className="game-layout">
          {/* SISI KIRI: CHARACTER SHEET */}
          <aside className="char-sidebar">
            <div className="sidebar-section sidebar-char-info">
              <h2>{activeChar.name}</h2>
              <p>{activeChar.class} Tingkat {activeChar.level}</p>
            </div>

            <div className="sidebar-section">
              <h3>Daya Hidup</h3>
              <div className="hp-bar-container">
                <div 
                  className="hp-bar" 
                  style={{ 
                    width: `${Math.max(0, Math.min(100, (activeChar.hp.current / activeChar.hp.max) * 100))}%`,
                    background: activeChar.hp.current / activeChar.hp.max <= 0.3 
                      ? 'linear-gradient(90deg, var(--color-crimson) 0%, #aa2222 100%)'
                      : 'linear-gradient(90deg, #2a5c2d 0%, #3e8e41 100%)'
                  }}
                ></div>
              </div>
              <div className={`sidebar-hp-text ${activeChar.hp.current / activeChar.hp.max <= 0.3 ? 'hp-critical' : ''}`}>
                <span>HP saat ini</span>
                <span>{activeChar.hp.current} / {activeChar.hp.max}</span>
              </div>
            </div>

            <div className="sidebar-section">
              <h3>Statistik</h3>
              <div className="sidebar-stats-grid">
                {Object.entries(activeChar.stats).map(([stat, val]) => (
                  <div key={stat} className="sidebar-stat-box">
                    <span className="sidebar-stat-name">{stat.toUpperCase()}</span>
                    <span className="sidebar-stat-value">{val}</span>
                    <span className="sidebar-stat-mod">({getModifierString(val)})</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="sidebar-section" style={{ flexGrow: 1 }}>
              <h3>Ransel Petualang</h3>
              <ul className="inventory-list">
                {activeChar.inventory.map((item, index) => (
                  <li key={index} className="inventory-item">
                    {item}
                  </li>
                ))}
                {activeChar.inventory.length === 0 && (
                  <li style={{ fontStyle: 'italic', fontSize: '0.85rem', color: '#888' }}>
                    Tas kosong...
                  </li>
                )}
              </ul>
            </div>
          </aside>

          {/* SISI KANAN: CHAT DM ROOM */}
          <section className="game-room">
            <div className="chat-history">
              {chatHistory.map((msg, index) => (
                <div key={index} className={`message message-${msg.sender}`}>
                  <div>
                    {msg.text.split('\n\n').map((para, i) => (
                      <p key={i}>{para}</p>
                    ))}
                  </div>

                  {/* Dice Rolls Badges */}
                  {msg.diceLog && (
                    <div className={`event-log ${msg.diceLog.includes('BERHASIL') ? 'dice-roll-success' : 'dice-roll-fail'}`}>
                      🎲 {msg.diceLog}
                    </div>
                  )}

                  {/* Applied Mechanics Changes Logs */}
                  {msg.appliedLogs && msg.appliedLogs.length > 0 && (
                    <div className="event-log mechanical-change-log">
                      ⚙️ Perubahan: {msg.appliedLogs.join(', ')}
                    </div>
                  )}
                </div>
              ))}

              {/* Campfire Loader (DM Thinking) */}
              {isLoading && (
                <div className="thinking-box">
                  <div className="campfire-flame"></div>
                  <span className="thinking-text">DM sedang menulis takdir kisah...</span>
                </div>
              )}

              {/* Scroll Helper */}
              <div ref={chatBottomRef}></div>
            </div>

            {/* INPUT ACTIONS BAR */}
            <form className="chat-input-bar" onSubmit={handleSendAction}>
              <input
                className="chat-input"
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="Ketik tindakan Anda... (misal: jalan ke utara, /roll perception, tebas monster)"
                disabled={isLoading}
                maxLength="200"
                required
              />
              <button 
                className="send-btn" 
                type="submit" 
                disabled={isLoading || !inputValue.trim()}
              >
                Kirim
              </button>
            </form>
          </section>
        </main>
      )}
    </div>
  );
}
