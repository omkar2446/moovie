const installButton = document.getElementById("install-app-button");
const installDialog = document.getElementById("install-help-dialog");
const installHelpDescription = document.getElementById("install-help-description");
const installHelpSteps = document.getElementById("install-help-steps");
let deferredInstallPrompt = null;

if (installButton && installDialog) {
  const isInstalled = window.matchMedia("(display-mode: standalone)").matches
    || window.navigator.standalone === true;

  if (!isInstalled) installButton.hidden = false;

  const isAppleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  if (isAppleMobile && installHelpDescription && installHelpSteps) {
    installHelpDescription.textContent = "Safari can add Shro to your home screen for a full-screen app experience.";
    installHelpSteps.innerHTML = `
      <div class="install-help-step"><span>1</span><p>Tap the <strong>Share</strong> button in Safari.</p></div>
      <div class="install-help-step"><span>2</span><p>Choose <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</p></div>
    `;
  }

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    installButton.hidden = false;
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    installButton.hidden = true;
  });

  installButton.addEventListener("click", async () => {
    if (!deferredInstallPrompt) {
      installDialog.showModal();
      return;
    }

    const prompt = deferredInstallPrompt;
    deferredInstallPrompt = null;
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice.outcome === "accepted") installButton.hidden = true;
  });

  document.getElementById("install-help-close")?.addEventListener("click", () => {
    installDialog.close();
  });
  document.getElementById("install-help-done")?.addEventListener("click", () => {
    installDialog.close();
  });
  installDialog.addEventListener("click", event => {
    if (event.target === installDialog) installDialog.close();
  });
}

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("/service-worker.js").catch(error => {
    console.error("Shro could not enable offline app support:", error);
  });
}
