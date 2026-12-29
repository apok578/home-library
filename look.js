// Runs before the page is drawn, so the chosen look never flashes. Boston is styles.css, Oxford adds oxford.css,
// and the others are in looks.css. The color is for the phone's status bar.
const LOOKS = { boston: '#e6dfd0', oxford: '#1b100a', trinity: '#1c3a36', rio: '#0f2e43' };

/** Show a look and return its name. Anything unknown shows Boston. */
function setLook(name) {
  if (name === 'admont') name = 'trinity'; // Trinity took Admont's place
  const look = Object.hasOwn(LOOKS, name) ? name : 'boston';
  document.documentElement.className = `look-${look}`;
  document.getElementById('oxford').media = look === 'oxford' ? 'all' : 'not all';
  document.querySelector('meta[name=theme-color]').content = LOOKS[look];
  return look;
}
setLook(localStorage.getItem('look'));
