(() => {
  // Forward legacy /?session= links straight to the dedicated /live page
  const existing = new URLSearchParams(window.location.search).get("session");
  if (existing && /^on_[a-f0-9]{8,16}$/i.test(existing)) {
    window.location.replace(`/live?session=${encodeURIComponent(existing)}`);
    return;
  }

  let creating = false;

  async function startNewSession(btn) {
    if (creating) return;
    creating = true;
    const prevText = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Starting...";
    try {
      const res = await fetch("/api/sessions", { method: "POST" });
      if (!res.ok) throw new Error("Could not create session");
      const data = await res.json();
      window.location.href = `/live?session=${encodeURIComponent(data.session_id)}`;
    } catch {
      btn.disabled = false;
      btn.textContent = prevText;
      creating = false;
      window.location.href = "/live";
    }
  }

  document.querySelectorAll(".js-start-onion").forEach((btn) => {
    btn.addEventListener("click", () => startNewSession(btn));
  });
})();
