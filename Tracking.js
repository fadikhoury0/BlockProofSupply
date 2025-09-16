document.addEventListener("DOMContentLoaded", async () => {
  console.log("📌 DOM Loaded. Tracking page initialization started...");

  const provider = new ethers.providers.Web3Provider(window.ethereum);

  window.contractReady = new Promise(async (resolve, reject) => {
    try {
      const res = await fetch("build/contracts/TunaSupplyChain.json");
      const data = await res.json();
      const network = await provider.getNetwork();
      const CONTRACT_ADDRESS = data.networks[network.chainId]?.address;
      const CONTRACT_ABI = data.abi;

      if (!CONTRACT_ADDRESS) return reject("❌ Contract not deployed on this network.");

      window.contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider);
      console.log("✅ Contract loaded:", CONTRACT_ADDRESS);
      resolve();
    } catch (err) {
      console.error("❌ Contract initialization failed:", err);
      alert("❌ Failed to initialize contract.");
      reject(err);
    }
  });

  // Show back to admin nav item only if admin connected AND localStorage walletConnected=true
  window.contractReady.then(async () => {
    const backNavItem = document.getElementById("backToAdminNavItem"); // nav bar item
    const backBtn = document.getElementById("backToAdminBtn"); // optional separate button

    if (!backNavItem && !backBtn) return;

    if (backNavItem) backNavItem.style.display = "none";
    if (backBtn) backBtn.style.display = "none";

    try {
      const accounts = await provider.listAccounts();
      const walletConnectedFlag = localStorage.getItem('walletConnected');

      if (
        accounts.length > 0 &&
        walletConnectedFlag === 'true'
      ) {
        const signer = provider.getSigner();
        const currentUserAddress = (await signer.getAddress()).toLowerCase();
        const storedAddress = localStorage.getItem('connectedAddress');

        if (storedAddress === currentUserAddress) {
          const currentUserRaw = await window.contract.getRawUser(currentUserAddress);
          const currentUserRole = parseInt(currentUserRaw[0]);
          if (currentUserRole === 6) { // admin role
            if (backNavItem) {
              backNavItem.style.display = "inline-block";
              backNavItem.onclick = (e) => {
                e.preventDefault();
                window.location.href = "dashboard_admin.html"; // Adjust as needed
              };
            }
            if (backBtn) {
              backBtn.style.display = "inline-block";
              backBtn.onclick = (e) => {
                e.preventDefault();
                window.location.href = "dashboard_admin.html"; // Adjust as needed
              };
            }
          }
        }
      }
    } catch (err) {
      console.warn("⚠️ Could not setup Back to Admin button:", err);
      if (backNavItem) backNavItem.style.display = "none";
      if (backBtn) backBtn.style.display = "none";
    }
  });

  // Auto-fill batch ID if provided in URL
  const urlParams = new URLSearchParams(window.location.search);
  const batchFromQuery = urlParams.get("batchId");
  if (batchFromQuery) {
    const input = document.getElementById("batchId");
    if (input) {
      input.value = batchFromQuery;
      fetchBatchDetails();
    }
  }
});

async function fetchBatchDetails() {
  const batchInput = document.getElementById("batchId");
  const batchId = batchInput?.value.trim();
  if (!batchId) return alert("❗ Please enter a Batch ID.");

  resetTrackingUI();

  try {
    await window.contractReady;

    const provider = new ethers.providers.Web3Provider(window.ethereum);

    // Detect wallet connection and admin role
    const accounts = await provider.listAccounts();
    let isAdmin = false;

    const walletConnectedFlag = localStorage.getItem('walletConnected');
    const storedAddress = localStorage.getItem('connectedAddress');

    if (
      accounts.length > 0 &&
      walletConnectedFlag === 'true'
    ) {
      const signer = provider.getSigner();
      const currentUserAddress = (await signer.getAddress()).toLowerCase();

      if (storedAddress === currentUserAddress) {
        const currentUserRaw = await window.contract.getRawUser(currentUserAddress);
        const currentUserRole = parseInt(currentUserRaw[0]);  // role at index 0
        isAdmin = currentUserRole === 6; // Admin role index is 6
      }
    }

    // Fetch product and tracking info
    const productId = await window.contract.getProductIdByBatch(batchId);
    const product = await window.contract.getProduct(productId);
    const tracking = await window.contract.getTrackingUpdates(productId);

    const status = parseInt(product[4]);
    const progressPercent = (status / 4) * 100;
    const prog = document.getElementById("progress");
    if (prog) prog.style.width = `${progressPercent}%`;

    const timeline = document.getElementById("trackingTimeline");
    timeline.innerHTML = ""; // Clear timeline before adding entries

    for (let i = 0; i < tracking.length; i++) {
      const update = tracking[i];
      const wallet = update.updatedBy;
      const role = update.role;

      // Show general info for all users
      let userName = "Unknown";
      try {
        const userRaw = await window.contract.getRawUser(wallet);
        userName = userRaw[2] || "Unknown"; // name at index 2
      } catch {
        // fallback to Unknown
      }
      
      const timestamp = new Date(update.timestamp * 1000).toLocaleString();

      let entryHTML = `
        <h4>#${i + 1} — ${getStatusLabel(update.newStatus)}</h4>
        <p>🔰 <strong>Role:</strong> ${getRoleName(role)}</p>
        <p>🌡️ <strong>Temperature:</strong> ${formatTemperature(update.temperature)}</p>
        <p>📅 <strong>Date:</strong> ${timestamp}</p>
        <p>👤 <strong>Name:</strong> ${userName}</p>
        <p>📍 <strong>Location:</strong> ${update.location}</p>
      `;

      // Show sensitive data only for Admin
      if (isAdmin) {
        entryHTML += `
          <p>🧾 <strong>Wallet:</strong> ${wallet}</p>
          <p>📝 <strong>Details:</strong> ${update.details || "N/A"}</p>
        `;
      }

      entryHTML += `<hr/>`;

      const entry = document.createElement("div");
      entry.className = "tracking-entry";
      entry.innerHTML = entryHTML;
      timeline.appendChild(entry);
    }

    function formatTemperature(temp) {
      if (!temp || temp === "N/A") return "N/A";
      const clean = temp.toString().trim().replace(/°C/g, '');
      return `${clean}°C`;
    }

    const meta = document.getElementById("productMetadataSection");
    if (meta) meta.style.setProperty("display", "block", "important");

    const metadata = product[6] || "";
    safeSetText("fishType", product[5]);
    const matchSize = metadata.match(/Size:\s*([\d.]+)kg/i);
    safeSetText("fishSize", matchSize ? `${matchSize[1]} kg` : "-");

    const lastLoc = tracking.at(-1)?.location || "-";
    const lastTemp = tracking.at(-1)?.temperature || "N/A";
    safeSetText("currentLocation", lastLoc);
    safeSetText("currentTemperature", lastTemp);

    // Transaction info visible only to Admin
    if (isAdmin) {
      const filter = window.contract.filters.ProductUpdated(productId);
      const events = await window.contract.queryFilter(filter, 0, "latest");
      if (events.length > 0) {
        const lastEvent = events.at(-1);
        const block = await provider.getBlock(lastEvent.blockNumber);
        safeSetText("transactionHash", lastEvent.transactionHash);
        safeSetText("blockNumber", lastEvent.blockNumber);
        safeSetText("timestamp", new Date(block.timestamp * 1000).toLocaleString());
      }
    } else {
      safeSetText("transactionHash", "-");
      safeSetText("blockNumber", "-");
      safeSetText("timestamp", "-");
    }

    console.log("✅ Tracking loaded for batch:", batchId);
  } catch (err) {
    console.error("❌ Failed to load tracking data:", err);
    alert("❌ Error fetching tracking details.");
  }
}

function resetTrackingUI() {
  const prog = document.getElementById("progress");
  if (prog) prog.style.width = "0%";

  const timeline = document.getElementById("trackingTimeline");
  if (timeline) timeline.innerHTML = "";

  ["fishType", "fishSize", "currentLocation", "currentTemperature", "transactionHash", "blockNumber", "timestamp"]
    .forEach(id => safeSetText(id, "-"));

  const meta = document.getElementById("productMetadataSection");
  if (meta) meta.style.display = "none";
}

function safeSetText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

function getStatusLabel(code) {
  return ["Caught", "InTransit", "Processed", "Packaged", "Delivered"][code] || "Unknown";
}

function getRoleName(code) {
  return ["None", "Fisherman", "Transportation", "Manufacturer", "Supplier", "Retailer", "Admin"][code] || "Unknown";
}
