document.addEventListener("DOMContentLoaded", async () => {
  // ————— Map‑picker logic —————
  let map, marker;
  const pickerBtn   = document.getElementById("locationPickerBtn");
  const mapModal    = document.getElementById("mapModal");
  const mapDiv      = document.getElementById("mapContainer");
  const closeBtn    = document.getElementById("mapClose");
  const locInput    = document.getElementById("deliveryLocation");

  pickerBtn.addEventListener("click", () => {
    mapModal.style.display = "flex";
    if (!map) {
      map = L.map(mapDiv).setView([34.0, 35.8], 8);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://openstreetmap.org/">OpenStreetMap</a> contributors'
      }).addTo(map);

      marker = L.marker([34.0, 35.8], { draggable: true }).addTo(map);
      marker.on("moveend", () => {
        const { lat, lng } = marker.getLatLng();
        locInput.value = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      });

      if (L.Control.Geocoder) {
        L.Control.geocoder({ defaultMarkGeocode: false })
          .on("markgeocode", e => {
            const c = e.geocode.center;
            marker.setLatLng(c);
            map.setView(c, 14);
            locInput.value = e.geocode.name;
          })
          .addTo(map);
      }
    }
  });

  closeBtn.addEventListener("click", () => {
    mapModal.style.display = "none";
  });

  // ————— Existing Retailer logic —————
  console.log("📌 DOM Loaded. Initializing retailer dashboard...");

  const form                       = document.getElementById("retailerForm");
  const fetchBtn                   = document.getElementById("fetchProductHistory");
  const updateBtn                  = document.getElementById("updateProduct");
  const showNotesBtn               = document.getElementById("showPreviousNotes");

  const batchInput                 = document.getElementById("batchId");
  const expirationDateInput        = document.getElementById("expirationDate");
  const deliveryLocationInput      = document.getElementById("deliveryLocation");
  const deliveryTemperatureInput   = document.getElementById("deliveryTemperature");

  const detailsSection             = document.getElementById("productDetails");
  const notesSection               = document.getElementById("previousNotes");

  const result                     = document.getElementById("retailerResult");
  const idResult                   = document.getElementById("retailerIdResult");
  const gasResult                  = document.getElementById("retailerTransactionCostResult");

  let currentProductId = null;
  let currentExpiration = "";

  // Initialize contract and check role
  try {
    await window.contractReady;
    const signer = window.contract.signer;
    const address = await signer.getAddress();
    const [role] = await window.contract.getUserDetails(address);
    if (parseInt(role) !== 5) {
      return alert("⛔ Access denied. Only Retailer users are allowed.");
    }
    console.log("✅ Retailer access granted");
  } catch (err) {
    console.error("❌ Initialization error:", err);
    return alert("❌ Contract or wallet initialization failed.");
  }

  // Fetch product info
  fetchBtn.addEventListener("click", async () => {
    const batchId = batchInput.value.trim();
    if (!batchId) return alert("🚨 Enter a valid Batch ID.");

    try {
      const productId = await window.contract.getProductIdByBatch(batchId);
      const product   = await window.contract.getProduct(productId);
      const tracking  = await window.contract.getTrackingUpdates(productId);

      if (!product || product.length < 9 || tracking.length === 0) {
        return alert("⚠️ Product data or tracking history is incomplete.");
      }

      currentProductId = productId;
      const lastIndex = tracking.length - 1;
      const status    = parseInt(product[4]);
      let temp        = tracking[lastIndex].temperature || "N/A";
      temp = temp.replace(/°+C+$/i, "").trim() + "°C";

      // Extract expiration date from tracking details
      currentExpiration = "";
      for (let i = lastIndex; i >= 0; i--) {
        const entry = tracking[i].details;
        const expMatch = entry.match(/Exp(?:iry|iration)?:?\s*([\d]{4}-[\d]{2}-[\d]{2})/i);
        if (expMatch) {
          currentExpiration = expMatch[1];
          break;
        }
      }

      expirationDateInput.value = currentExpiration;
      expirationDateInput.readOnly = true;
      if (!currentExpiration) {
        expirationDateInput.placeholder = "❗ Not found in metadata";
      }

      const statusLabels = ["Caught", "InTransit", "Processed", "Packaged", "Delivered"];
      document.getElementById("displayBatchId").textContent       = `🆔 ${product[1]}`;
      document.getElementById("displayStatus").textContent        = `📦 Status: ${statusLabels[status]}`;
      document.getElementById("displayLocation").textContent      = `📍 ${tracking[lastIndex].location || "N/A"}`;
      document.getElementById("displayTemperature").textContent   = currentExpiration
        ? `🌡️ ${temp} (Expires: ${currentExpiration})`
        : `🌡️ ${temp}`;
      document.getElementById("displayNotes").textContent         = `📝 ${tracking[lastIndex].details || "N/A"}`;

      detailsSection.style.display = "block";
      console.log("📦 Product loaded:", productId);
    } catch (err) {
      console.error("❌ Failed to fetch product:", err);
      alert("❌ Could not retrieve product.");
      detailsSection.style.display = "none";
      currentProductId = null;
    }
  });

  // Mark as Delivered
  updateBtn.addEventListener("click", async () => {
    if (!currentProductId)     return alert("⚠️ Load a batch first.");
    if (!currentExpiration)    return alert("⚠️ Expiration date missing.");

    const loc  = deliveryLocationInput.value.trim();
    let   temp = deliveryTemperatureInput.value.trim();
    if (!loc || !temp)         return alert("🚨 Please fill in location and temperature.");

    temp = temp.replace(/°+C+$/i, "").trim() + "°C";

    try {
      const product = await window.contract.getProduct(currentProductId);
      const status  = parseInt(product[4]);
      if (status !== 3)         return alert("🚫 Product must be in 'Packaged' status before delivery.");

      const metadata = `Retail delivery | Expiration: ${currentExpiration}`;
      const tx       = await window.contract.updateProduct(
        currentProductId,
        4, // Delivered
        loc,
        temp,
        metadata
      );
      const receipt = await tx.wait();

      result.style.display   = "block";
      idResult.textContent   = `✅ Tx Hash: ${receipt.transactionHash}`;
      gasResult.textContent  = `💰 Gas: ${ethers.utils.formatEther(receipt.gasUsed.mul(receipt.effectiveGasPrice))} ETH`;

      const blk = document.createElement("p");
      blk.textContent = `🔢 Block: ${receipt.blockNumber}`;
      result.appendChild(blk);

      // Store QR code URL on-chain
      const host = window.location.hostname;
      const qrUrl = `http://${host}:5500/Tracking.html?batchId=${product[1]}`;
      await window.contract.storeQrCode(product[1], qrUrl);
      console.log("✅ QR code URL stored on-chain:", qrUrl);

      form.reset?.();
      expirationDateInput.value       = "";
      deliveryLocationInput.value     = "";
      deliveryTemperatureInput.value  = "";
      currentProductId = null;
      currentExpiration = "";
    } catch (err) {
      console.error("❌ Delivery update failed:", err);
      alert("❌ Failed to update product delivery.");
    }
  });

  // Show Notes History
  showNotesBtn.addEventListener("click", async () => {
    if (!currentProductId) return alert("🚨 Enter a batch ID first.");

    try {
      const tracking = await window.contract.getTrackingUpdates(currentProductId);
      notesSection.innerHTML = "";
      const roleMap = { 1:"Fisherman",2:"Transportation",3:"Manufacturer",4:"Supplier",5:"Retailer",6:"Admin" };

      for (let i = 0; i < tracking.length; i++) {
        const u = tracking[i];
        const user = await window.contract.getRawUser(u.updatedBy);
        const time = new Date(u.timestamp * 1000).toLocaleString();
        const entry = document.createElement("div");
        entry.classList.add("tracking-log-entry");
        entry.innerHTML = `
          <p><strong>#${i+1}</strong></p>
          <p>👤 Name: ${user[2]}</p>
          <p>🔰 Role: ${roleMap[u.role]||"Unknown"}</p>
          <p>🕒 Time: ${time}</p>
          <p>📝 Note: ${u.details}</p>
          <hr/>
        `;
        notesSection.appendChild(entry);
      }
      console.log("📒 Notes displayed.");
    } catch (err) {
      console.error("❌ Notes load error:", err);
      alert("❌ Failed to fetch tracking notes.");
    }
  });

  // Revert Logic
  const revertBtn       = document.getElementById("revertButton");
  const revertInput     = document.getElementById("revertBatchId");
  const revertResultDiv = document.getElementById("revertResult");
  const revertStatus    = document.getElementById("revertStatus");

  if (revertBtn) {
    revertBtn.addEventListener("click", async () => {
      const batchId = revertInput.value.trim();
      if (!batchId) return alert("🚨 Enter a valid Batch ID to revert.");

      try {
        const productId = await window.contract.getProductIdByBatch(batchId);
        const tx        = await window.contract.revertProduct(productId);
        const receipt   = await tx.wait();

        revertResultDiv.style.display = "block";
        revertStatus.innerHTML = `
          ✅ Batch reverted successfully!<br>
          📜 Tx: ${receipt.transactionHash}<br>
          🔢 Block: ${receipt.blockNumber}<br>
          💰 Gas: ${ethers.utils.formatEther(receipt.gasUsed.mul(receipt.effectiveGasPrice))} ETH
        `;
        console.log("✅ Batch reverted:", batchId);
      } catch (err) {
        console.error("❌ Revert failed:", err);
        alert("❌ Revert operation failed. Check console.");
      }
    });
  }
});