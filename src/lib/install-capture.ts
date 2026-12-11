/**
 * Runs before React loads: Chrome's install offer (Android, desktop) can arrive early, so keep it
 * for our own Install button instead of letting the browser show its bar.
 */
export const INSTALL_CAPTURE_SCRIPT = `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__sosInstall=e;dispatchEvent(new Event("sos-install"))});addEventListener("appinstalled",function(){window.__sosInstall=null;dispatchEvent(new Event("sos-install"))});`;
