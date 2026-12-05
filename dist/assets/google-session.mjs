import {
  hostedClientId,
  READ_SCOPE,
  validClientId,
  googleReports,
} from "./search-console.mjs";
import { $, say, stored } from "./report-elements.mjs";
const ID_KEY = "searchfield-google-client";
export function googleSession(onConnected, onDisconnect) {
  let controller, googleLoad, properties = [];
  let clientId = stored(ID_KEY) || hostedClientId(location.origin),
    token = "",
    expires = 0;
  function reports(signal) {
    if (!token || Date.now() >= expires) {
      disconnect(false);
      throw Object.assign(
        Error("Your Google session expired. Connect again."),
        { status: 401 },
      );
    }
    return googleReports(token, signal);
  }
  function disconnect(revoke) {
    const old = token;
    token = "";
    expires = 0;
    properties = [];
    controller?.abort();
    onDisconnect();
    $("sc-connect").hidden = false;
    $("sc-connect").disabled = false;
    $("sc-end").hidden = true;
    $("sc-setup").hidden = false;
    $("sc-session").textContent =
      "Connect a Google account with access to a verified property. SearchfieldSEO requests read-only access.";
    if (revoke && old) window.google?.accounts?.oauth2?.revoke(old, () => {});
    say("Disconnected.");
  }
  function loadGoogle() {
    if (window.google?.accounts?.oauth2) return Promise.resolve();
    if (googleLoad) return googleLoad;
    googleLoad = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      const timer = setTimeout(failed, 15000);
      function failed() {
        clearTimeout(timer);
        script.remove();
        googleLoad = null;
        reject(
          Error(
            "Google sign-in could not load. Check your connection and try again.",
          ),
        );
      }
      script.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      script.onerror = failed;
      document.head.append(script);
    });
    return googleLoad;
  }
  function warmup() {
    if (validClientId(clientId)) loadGoogle().catch(() => {});
  }
  $("sc-origin").textContent = location.origin;
  $("sc-id").value = clientId;
  if (!validClientId(clientId)) {
    $("sc-setup").open = true;
    say("One-time setup: save the public Google client ID for this studio.");
  }
  warmup();
  $("sc-config").onclick = () => {
    const value = $("sc-id").value.trim();
    if (!validClientId(value)) {
      say(
        "Enter a public Web OAuth client ID ending in .apps.googleusercontent.com.",
      );
      return;
    }
    clientId = value;
    try {
      localStorage.setItem(ID_KEY, value);
    } catch {}
    $("sc-setup").open = false;
    warmup();
    say("Ready to connect your Google account.");
  };
  async function receive(response) {
    $("sc-connect").disabled = false;
    if (response.error || !response.access_token) {
      say("Google sign-in did not complete. You can connect again.");
      return;
    }
    if (
      !window.google.accounts.oauth2.hasGrantedAllScopes(response, READ_SCOPE)
    ) {
      say(
        "Google did not grant read-only Search Console access. Connect again to allow it.",
      );
      return;
    }
    controller?.abort();
    controller = new AbortController();
    const current = controller;
    token = response.access_token;
    expires = Date.now() + (Number(response.expires_in) || 3600) * 1000;
    $("sc-setup").hidden = true;
    $("sc-connect").hidden = true;
    $("sc-end").hidden = false;
    $("sc-session").textContent = "Connected to Google with read-only access.";
    say("Loading verified properties…");
    try {
      const sites = await reports(current.signal).sites();
      if (current.signal.aborted) return;
      properties = sites;
      if (!sites.length) {
        say(
          "This account has no verified Search Console properties. Disconnect to choose another account.",
        );
        return;
      }
      await onConnected(sites);
    } catch (e) {
      if (!current.signal.aborted) {
        disconnect(false);
        say(e.message);
      }
    }
  }
  $("sc-connect").onclick = async () => {
    if (!validClientId(clientId)) {
      $("sc-setup").open = true;
      $("sc-id").focus();
      say("Save the public Google client ID to enable sign-in.");
      return;
    }
    try {
      // A popup must open in a user gesture. A slow first load needs a second click.
      if (!window.google?.accounts?.oauth2) {
        await loadGoogle();
        say("Google is ready. Click Connect Google account.");
        return;
      }
      const oauth = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: READ_SCOPE,
        include_granted_scopes: false,
        callback: receive,
        error_callback: () => {
          $("sc-connect").disabled = false;
          say(
            "Google sign-in closed or the popup was blocked. Allow the popup and try again.",
          );
        },
      });
      $("sc-connect").disabled = true;
      say("Waiting for Google sign-in…");
      oauth.requestAccessToken({ prompt: "select_account" });
    } catch (e) {
      $("sc-connect").disabled = false;
      say(e.message || "Google sign-in could not start. Try again.");
    }
  };
  $("sc-end").onclick = () => disconnect(true);
  function forProperty(site, signal) {
    if (!token) throw Error("Connect Google on this page to load search data.");
    if (!properties.includes(site)) throw Error("The connected Google account does not list this property.");
    return reports(signal || controller?.signal);
  }
  return { reports, forProperty, disconnect };
}
