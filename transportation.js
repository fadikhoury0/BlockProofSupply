document.addEventListener("DOMContentLoaded", async () => {
  console.log("📌 DOM Loaded. Initializing transportation dashboard...");

  // ——— Map Picker Logic ———
  let map, marker;
  const pickerBtn       = document.getElementById("locationPickerBtn");
  const mapModal        = document.getElementById("mapModal");
  const mapDiv          = document.getElementById("mapContainer");
  const closeBtn        = document.getElementById("mapClose");
  const destinationInput= document.getElementById("location");

  pickerBtn.addEventListener("click", () => {
    mapModal.style.display = "flex";
    if (!map) {
      map = L.map(mapDiv).setView([34.0, 35.8], 8);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://openstreetmap.org/">OpenStreetMap</a> contributors'
      }).addTo(map);

      marker = L.marker([34.0, 35.8], { draggable: true }).addTo(map);
      marker.on("moveend", () => {
        const { lat, lng } = marker.getLatLng();
        destinationInput.value = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      });

      if (L.Control.Geocoder) {
        L.Control.geocoder({ defaultMarkGeocode: false })
          .on("markgeocode", e => {
            const c = e.geocode.center;
            marker.setLatLng(c);
            map.setView(c, 14);
            destinationInput.value = e.geocode.name;
          })
          .addTo(map);
      }
    }
  });

  closeBtn.addEventListener("click", () => {
    mapModal.style.display = "none";
  });

  // ——— Existing Transportation Logic ———

  // Elements for transportation update
  const form                    = document.getElementById("transportationForm");
  const transportResult         = document.getElementById("transportResult");
  const batchIdResult           = document.getElementById("transportIdResult");
  const transactionCostResult   = document.getElementById("transportTransactionCostResult");
  const blockNumberResult       = document.getElementById("transportBlockNumber");

  const loadBatchBtn    = document.getElementById("loadBatchBtn");
  const batchPreview    = document.getElementById("batchPreview");
  const previewFishType = document.getElementById("previewFishType");
  const previewLocation = document.getElementById("previewLocation");
  const previewMetadata = document.getElementById("previewMetadata");

  // Elements for form inputs
  const batchIdInput      = document.getElementById("batchId");
  const sizeInput         = document.getElementById("size");
  const startDateInput    = document.getElementById("startDate");
  const endDateInput      = document.getElementById("endDate");
  const driverNameInput   = document.getElementById("driverName");
  const vehicleIdInput    = document.getElementById("vehicleId");
  const temperatureInput  = document.getElementById("temperature");
  const notesInput        = document.getElementById("notes");

  // Revert section elements
  const revertBtn         = document.getElementById("revertButton");
  const revertInput       = document.getElementById("revertBatchId");
  const revertResultDiv   = document.getElementById("revertResult");
  const revertStatusText  = document.getElementById("revertStatus");

  // Wait for wallet and contract to be ready
  try {
    await window.contractReady;
    if (!window.contract || !window.ethereum) {
      alert("🚨 Contract not initialized or wallet not connected.");
      return;
    }
    const signer       = window.contract.signer;
    const userAddress  = await signer.getAddress();
    const [role]       = await window.contract.getUserDetails(userAddress);
    if (parseInt(role) !== 2) {
      alert("⛔ Only Transportation users can access this dashboard.");
      return;
    }
  } catch (err) {
    console.error("❌ Contract or wallet initialization failed:", err);
    alert("❌ Initialization failed.");
    return;
  }

  // Load Batch Info for Transportation Update
  loadBatchBtn.addEventListener("click", async () => {
    const batchId = batchIdInput.value.trim();
    if (!batchId) return alert("❗ Enter a valid Batch ID.");

    try {
      const productId   = await window.contract.getProductIdByBatch(batchId);
      const productData = await window.contract.getProduct(productId);

      if (!productData || productData.length < 9) {
        alert("⚠️ Product data is missing or malformed.");
        return;
      }

      if (parseInt(productData[4]) !== 0) {
        alert("⚠️ Product must be in 'Caught' status to proceed with transportation.");
        return;
      }

      const fishType     = productData[5];
      const metadata     = productData[6] || "No metadata available.";
      const lastUpdate   = await window.contract.getLastTrackingUpdate(productId);
      const actualLoc    = lastUpdate[4] || "Unknown";
      const sizeMatch    = metadata.match(/Size:\s*([\d.]+)kg/i);
      const extractedSize= sizeMatch ? sizeMatch[1].trim() : "";

      batchPreview.style.display = "block";
      previewFishType.textContent = `🐟 Fish Type: ${fishType}`;
      previewLocation.innerHTML   = `
        📍 Last Known: <strong>${actualLoc}</strong><br/>
        🧭 Manual Entry: Same as Last Known (if unchanged)
      `;
      previewMetadata.textContent = `📝 Metadata: ${metadata}`;

      sizeInput.value         = extractedSize;
      sizeInput.readOnly      = true;
      destinationInput.value  = actualLoc;
    } catch (err) {
      console.error("❌ Error fetching batch:", err);
      alert("❌ Failed to fetch batch. Check if the Batch ID is correct.");
    }
  });

  // Submit Transportation Update
  form.addEventListener("submit", async (e) => {
    e.preventDefault();

    const batchId     = batchIdInput.value.trim();
    const startDate   = startDateInput.value.trim();
    const endDate     = endDateInput.value.trim();
    const destination = destinationInput.value.trim();
    const driverName  = driverNameInput.value.trim();
    const vehicleId   = vehicleIdInput.value.trim();
    const temperature = temperatureInput.value.trim();
    const notes       = notesInput.value.trim();
    const size        = sizeInput.value.trim();

    if (!batchId || !startDate || !endDate || !destination || !driverName || !vehicleId || !temperature || !notes || !size) {
      return alert("🚨 Please complete all fields.");
    }

    try {
      const productId   = await window.contract.getProductIdByBatch(batchId);
      const productData = await window.contract.getProduct(productId);

      if (parseInt(productData[4]) !== 0) {
        return alert("⛔ Product must be in 'Caught' status to proceed with transportation.");
      }

      const detailString =
        `Transport by ${driverName}, Vehicle: ${vehicleId}, Departure: ${startDate}, Arrival: ${endDate}, ` +
        `Temp: ${temperature}°C, Size: ${size}kg, Notes: ${notes}`;

      const tx      = await window.contract.updateProduct(
        productId,
        1,
        destination,
        `${temperature}°C`,
        detailString
      );
      const receipt = await tx.wait();

      transportResult.style.display         = "block";
      batchIdResult.textContent             = `📜 Tx: ${receipt.transactionHash}`;
      transactionCostResult.textContent     = `💰 Gas Used: ${ethers.utils.formatEther(receipt.gasUsed.mul(receipt.effectiveGasPrice))} ETH`;
      blockNumberResult.textContent         = `🔢 Block: ${receipt.blockNumber}`;

      form.reset();
      batchPreview.style.display = "none";
      console.log("✅ Transportation update submitted.");
    } catch (err) {
      console.error("❌ Submit failed:", err);
      alert("❌ Failed to submit transport update. Check console.");
    }
  });

  // Revert Logic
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

        revertResultDiv.style.display      = "block";
        revertStatusText.innerHTML         =
          `✅ Batch reverted successfully!<br>` +
          `📜 Tx: ${receipt.transactionHash}<br>` +
          `🔢 Block: ${receipt.blockNumber}<br>` +
          `💰 Gas: ${ethers.utils.formatEther(receipt.gasUsed.mul(receipt.effectiveGasPrice))} ETH`;
        console.log("✅ Batch reverted:", batchId);
      } catch (err) {
        console.error("❌ Revert failed:", err);
        alert("❌ Revert operation failed. Check console for details.");
      }
    });
  }
});
