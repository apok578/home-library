// Runs before the page is drawn, so the chosen look never flashes. Boston is styles.css; Oxford adds oxford.css.
function setLook(look) {
  const oxford = look === 'oxford';
  document.getElementById('oxford').media = oxford ? 'all' : 'not all';
  document.querySelector('meta[name=theme-color]').content = oxford ? '#1b100a' : '#e6dfd0';
}
setLook(localStorage.getItem('look'));
