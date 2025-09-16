document.addEventListener("DOMContentLoaded", async () => {
  // ————— Map‑picker logic —————
  let map, marker;
  const pickerBtn   = document.getElementById("locationPickerBtn");
  const mapModal    = document.getElementById("mapModal");
  const mapDiv      = document.getElementById("mapContainer");
  const closeBtn    = document.getElementById("mapClose");
  const locInput    = document.getElementById("location");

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

  // ————— Existing Supplier logic —————
  console.log("📌 DOM Loaded. Initializing supplier dashboard...");

  const supplierForm = document.getElementById("supplierForm");
  const supplierResult = document.getElementById("supplierResult");
  const supplierIdResult = document.getElementById("supplierIdResult");
  const supplierTransactionCostResult = document.getElementById("supplierTransactionCostResult");

  const lookupBtn = document.getElementById("lookupBtn");
  const batchIdInput = document.getElementById("batchId");

  const previewBox = document.getElementById("productPreview");
  const previewFishType = document.getElementById("previewFishType");
  const previewLocation = document.getElementById("previewLocation");
  const previewMetadata = document.getElementById("previewMetadata");

  const timeInput = document.getElementById("time");
  const sizeInput = document.getElementById("size");
  const notesInput = document.getElementById("notes");
  const supplierNameInput = document.getElementById("supplierName");
  const phoneInput = document.getElementById("phoneNumber");
  const emailInput = document.getElementById("email");

  let currentProductId = null;
  let lastKnownLocation = "";
  let lastKnownTemperature = "";

  // Ensure required DOM elements are present
  if (!supplierForm || !lookupBtn || !batchIdInput || !previewBox) {
    console.error("❌ Required elements missing from DOM.");
    return;
  }

  // Contract Initialization
  try {
    await window.contractReady;
    if (!window.contract || !window.contract.signer) throw new Error("Contract not initialized.");
    console.log("✅ Contract ready.");
  } catch (err) {
    alert("🚨 Wallet or contract not initialized.");
    return;
  }

  // Role check: Supplier
  try {
    const signer = window.contract.signer;
    const address = await signer.getAddress();
    const [role] = await window.contract.getUserDetails(address);
    if (parseInt(role) !== 4) {
      alert("⛔ Only Supplier users are allowed.");
      return;
    }
  } catch (err) {
    console.error("❌ Role check failed:", err);
    alert("User role verification failed.");
    return;
  }

  // Lookup Batch Info
  lookupBtn.addEventListener("click", async () => {
    const batchId = batchIdInput.value.trim();
    if (!batchId) {
      alert("❗ Please enter a valid Batch ID.");
      return;
    }

    try {
      const isRegistered = await window.contract.isBatchRegistered(batchId);
      if (!isRegistered) throw new Error("Batch ID not found on-chain.");

      const productId = await window.contract.getProductIdByBatch(batchId);
      const product = await window.contract.getProduct(productId);
      const status = parseInt(product[4]);

      if (!product || product.length < 9) {
        alert("⚠️ Product data is missing or malformed.");
        return;
      }

      if (status !== 3) {
        alert("⚠️ Product must be in 'Packaged' status before supplier update.");
        return;
      }

      currentProductId = productId;

      const fishType = product[5];
      const metadata = product[6] || "";

      // Get latest tracking location + temperature
      const tracking = await window.contract.getLastTrackingUpdate(productId);
      lastKnownLocation = tracking[4] || "Unknown";
      lastKnownTemperature = tracking[5] || "Unknown";

      // Extract size from metadata
      const sizeMatch = metadata.match(/Size:\s*([\d.]+)kg/i);
      const extractedSize = sizeMatch ? sizeMatch[1].trim() : "";

      // Fill preview box
      previewBox.style.display = "block";
      previewFishType.textContent = `🐟 Fish Type: ${fishType}`;
      previewLocation.innerHTML = `
        📍 Last Known: <strong>${lastKnownLocation}</strong><br/>
        🧭 Manual Entry: Will be same as Last Known unless changed.
      `;
      previewMetadata.textContent = `📝 Metadata: ${metadata}`;

      sizeInput.value = extractedSize;
      sizeInput.readOnly = true;
    } catch (err) {
      console.error("❌ Batch lookup failed:", err);
      alert("❌ Failed to load batch: " + err.message);
      previewBox.style.display = "none";
      currentProductId = null;
      lastKnownLocation = "";
      lastKnownTemperature = "";
    }
  });

  // Submit Supplier Update
  supplierForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!currentProductId) {
      alert("🚨 You must first lookup a batch.");
      return;
    }

    const supplierName = supplierNameInput.value.trim();
    const phoneNumber  = phoneInput.value.trim();
    const email        = emailInput.value.trim();
    const time         = timeInput.value.trim();
    const size         = sizeInput.value.trim();
    const notes        = notesInput.value.trim();
    const facilityLoc  = locInput.value || lastKnownLocation;

    if (!supplierName || !phoneNumber || !email || !time || !size || !notes) {
      alert("🚨 All fields are required.");
      return;
    }

    try {
      const product = await window.contract.getProduct(currentProductId);
      const status  = parseInt(product[4]);

      if (status !== 3) {
        return alert("⛔ Only packaged products can be processed by suppliers.");
      }

      const oldMeta = product[6] || "";
      const newMetadata = 
        `Time Received: ${time}, Supplier: ${supplierName}, Phone: ${phoneNumber}, Email: ${email}` +
        `, Size: ${size}kg, Notes: ${notes} | Prev: ${oldMeta}`;

      const tx = await window.contract.updateProduct(
        currentProductId,
        3, // Status.Packaged
        facilityLoc,
        `${lastKnownTemperature}°C`,
        newMetadata
      );

      const receipt = await tx.wait();

      // Show results
      supplierResult.style.display = "block";
      supplierIdResult.textContent = `✅ Transaction ID: ${receipt.transactionHash}`;
      supplierTransactionCostResult.textContent = `💰 Gas Used: ${ethers.utils.formatEther(
        receipt.gasUsed.mul(receipt.effectiveGasPrice)
      )} ETH`;
      const blockDisplay = document.createElement("p");
      blockDisplay.textContent = `🔢 Block #: ${receipt.blockNumber}`;
      supplierResult.appendChild(blockDisplay);

      supplierForm.reset();
      batchIdInput.value = "";
      previewBox.style.display = "none";
      currentProductId = null;
      lastKnownLocation = "";
      lastKnownTemperature = "";
      locInput.value = "";
      console.log("✅ Supplier data successfully submitted.");
    } catch (err) {
      const reason = err?.data?.data?.reason || err.message;
      console.error("❌ Blockchain Error:", reason);
      alert("❌ Submission failed: " + reason);
    }
  });

  // Revert Logic
  const revertBtn = document.getElementById("revertButton");
  const revertInput = document.getElementById("revertBatchId");
  if (revertBtn) {
    revertBtn.addEventListener("click", async () => {
      const batchId = revertInput.value.trim();
      if (!batchId) {
        return alert("🚨 Please enter a valid Batch ID to revert.");
      }

      try {
        const productId = await window.contract.getProductIdByBatch(batchId);
        const tx        = await window.contract.revertProduct(productId);
        const receipt   = await tx.wait();

        const revertResultDiv = document.getElementById("revertResult");
        const revertStatusText = document.getElementById("revertStatus");
        revertResultDiv.style.display = "block";
        revertStatusText.innerHTML = `
          ✅ Batch reverted successfully!<br>
          📜 Tx: ${receipt.transactionHash}<br>
          🔢 Block: ${receipt.blockNumber}<br>
          💰 Gas: ${ethers.utils.formatEther(receipt.gasUsed.mul(receipt.effectiveGasPrice))} ETH
        `;
        console.log("✅ Batch reverted:", batchId);
      } catch (err) {
        console.error("❌ Revert failed:", err);
        alert("❌ Revert operation failed. Check console for details.");
      }
    });
  }
});
