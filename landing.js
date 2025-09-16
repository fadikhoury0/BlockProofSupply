document.addEventListener("DOMContentLoaded", () => {
  console.log("📌 Landing page ready.");

  const trackBtn = document.getElementById("trackButton");
  const input = document.getElementById("batchSearch");

  if (!trackBtn || !input) {
    console.error("❌ Missing tracking button or input field in DOM.");
    return;
  }

  trackBtn.addEventListener("click", () => {
    const batchId = input.value.trim();

    if (!batchId) {
      alert("❗ Please enter a valid Batch ID to track.");
      return;
    }

    // Redirect to Tracking.html with the batchId in the URL as a query parameter
    const trackingUrl = new URL("Tracking.html", window.location.origin);
    trackingUrl.searchParams.set("batchId", batchId);
    window.location.href = trackingUrl.toString();
  });
});
