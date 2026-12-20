const copyButton = document.getElementById('copy-link');
const copyStatus = document.getElementById('copy-status');
copyButton.addEventListener('click', async () => {
  const url = new URL(window.location.href); url.hash = '';
  try {
    await navigator.clipboard.writeText(url.href);
    copyButton.textContent = 'Link copied';
    copyStatus.textContent = 'Project link copied to clipboard.';
    setTimeout(() => { copyButton.textContent = 'Copy project link'; }, 2500);
  } catch {
    copyStatus.textContent = 'Select and copy the address from your browser address bar.';
    copyButton.textContent = 'Copy the browser address';
  }
});
