// Menu: show each game's saved progress on its card (every game saves its own progress in this browser).
const d = JSON.parse(localStorage.getItem('skyforge') || '{}'), e = JSON.parse(localStorage.getItem('emberkeep') || '{}');
const times = Object.values(d.best || {});
document.getElementById('driftBest').textContent = (d.coins ? `🪙 ${d.coins} coins` : 'New game') + (times.length ? ` · ${times.length}/3 worlds finished` : '');
const v = JSON.parse(localStorage.getItem('vanguard-profile') || '{}');
document.getElementById('vanBest').textContent = v.matches ? `Level ${v.level} · ${v.wins}/${v.matches} wins` : 'New game';
document.getElementById('emberBest').textContent = e.wave ? `Best: night ${e.wave} · ${e.kills} banished` : 'New game';
