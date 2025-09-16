document.addEventListener("DOMContentLoaded", async () => {
  console.log("📌 DOM Loaded. Initializing manufacturer dashboard...");

  // ————— Map‑picker logic —————
  let map, marker;
  const pickerBtn     = document.getElementById("locationPickerBtn");
  const mapModal      = document.getElementById("mapModal");
  const mapDiv        = document.getElementById("mapContainer");
  const closeBtn      = document.getElementById("mapClose");
  const locInput      = document.getElementById("facilityLocation");

  pickerBtn.addEventListener("click", () => {
    mapModal.style.display = "flex";
    if (!map) {
      // Initialize map centered on Lebanon
      map = L.map(mapDiv).setView([34.0, 35.8], 8);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://openstreetmap.org/">OpenStreetMap</a> contributors'
      }).addTo(map);

      // Draggable marker
      marker = L.marker([34.0, 35.8], { draggable: true }).addTo(map);
      marker.on("moveend", () => {
        const { lat, lng } = marker.getLatLng();
        locInput.value = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      });

      // Geocoder search bar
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


  // ————— Your existing Manufacturer logic —————

  const form              = document.getElementById("manufacturingForm");
  const result            = document.getElementById("processingResult");
  const idText            = document.getElementById("processingIdResult");
  const costText          = document.getElementById("processingCostResult");
  const blockNumberText   = document.getElementById("processingBlockNumber");

  const lookupBtn         = document.getElementById("lookupBtn");
  const batchLookup       = document.getElementById("batchLookup");
  const previewType       = document.getElementById("previewType");
  const previewMetadata   = document.getElementById("previewMetadata");
  const previewStatus     = document.getElementById("previewStatus");
  const previewBox        = document.getElementById("productPreview");

  const tunaTypeInput     = document.getElementById("tunaType");
  const sizeInput         = document.getElementById("size");
  const productTypeInput  = document.getElementById("productType");
  const packagingInput    = document.getElementById("packaging");
  const tempInput         = document.getElementById("temperature");
  const prodDateInput     = document.getElementById("productionDate");
  const expiryDateInput   = document.getElementById("expiryDate");
  const inspectorInput    = document.getElementById("inspector");
  const notesInput        = document.getElementById("notes");

  const revertBtn         = document.getElementById("revertButton");
  const revertInput       = document.getElementById("revertBatchId");
  const revertResultDiv   = document.getElementById("revertResult");
  const revertStatusText  = document.getElementById("revertStatus");

  let currentProductId    = null;

  // Role check
  try {
    await window.contractReady;
    const signer = window.contract.signer;
    const address = await signer.getAddress();
    const [role] = await window.contract.getUserDetails(address);
    if (parseInt(role) !== 3) {
      alert("⛔ Only Manufacturer users are allowed.");
      return;
    }
  } catch (err) {
    console.error("❌ Role verification failed:", err);
    alert("User role could not be verified.");
    return;
  }

  // Lookup batch
  lookupBtn.addEventListener("click", async () => {
    const batchId = batchLookup.value.trim();
    if (!batchId) return alert("❗ Please enter a valid Batch ID.");

    try {
      const productId = await window.contract.getProductIdByBatch(batchId);
      const product   = await window.contract.getProduct(productId);
      if (!product || product.length < 9) {
        alert("⚠️ Product data is malformed.");
        return;
      }

      currentProductId = productId;
      const statusCode = parseInt(product[4]);
      const fishType   = product[5];
      const metadata   = product[6] || "";

      previewBox.style.display = "block";
      previewType.textContent     = fishType || "-";
      previewMetadata.textContent = metadata || "-";
      previewStatus.textContent   = getStatusLabel(statusCode);

      tunaTypeInput.value   = fishType || "";
      tunaTypeInput.readOnly = true;
      const sizeMatch       = metadata.match(/Size:\s*([\d.]+)kg/i);
      if (sizeMatch) {
        sizeInput.value    = sizeMatch[1];
        sizeInput.readOnly = true;
      }

      if (statusCode !== 1) {
        alert("⚠️ This batch is not in transit and cannot be processed yet.");
      }

      console.log("ℹ️ Product loaded:", productId);
    } catch (err) {
      console.error("❌ Lookup failed:", err);
      alert("❌ Batch ID not found.");
      previewBox.style.display = "none";
      currentProductId = null;
    }
  });

  // Process batch
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!currentProductId) {
      alert("🚨 Please lookup and select a batch first.");
      return;
    }

    const formData       = new FormData(form);
    const tunaType       = formData.get("tunaType");
    const size           = formData.get("size");
    const temperature    = formData.get("temperature");
    const productionDate = formData.get("productionDate");
    const expiryDate     = formData.get("expiryDate");
    const productType    = formData.get("productType");
    const packaging      = formData.get("packaging");
    const inspector      = formData.get("inspector");
    const notes          = formData.get("notes");
    const facilityLoc    = locInput.value || "Manufacturer Facility";

    if (!tunaType || !size || !temperature || !productionDate || !expiryDate || !productType || !inspector) {
      alert("🚨 Please fill in all required fields.");
      return;
    }

    try {
      const product       = await window.contract.getProduct(currentProductId);
      const currentStatus = parseInt(product[4]);
      if (currentStatus !== 1) {
        return alert("⛔ Only batches in 'InTransit' status can be processed.");
      }

      const previousMeta = product[6] || "";
      let newMeta = 
        `Product Type: ${productType} | Inspector: ${inspector} | Production: ${productionDate} | Expiry: ${expiryDate}` +
        ` | Tuna Type: ${tunaType} | Size: ${size}kg | Temperature: ${temperature}°C` +
        (packaging ? ` | Package: ${packaging}` : "") +
        (notes ? ` | Notes: ${notes}` : "") +
        ` | Prev: ${previousMeta}`;

      const tx = await window.contract.updateProduct(
        currentProductId,
        3, // Packaged
        facilityLoc,
        `${temperature}°C`,
        newMeta
      );
      const receipt = await tx.wait();

      result.style.display      = "block";
      idText.textContent        = `📦 Tx Hash: ${receipt.transactionHash}`;
      costText.textContent      = `💰 Gas Used: ${ethers.utils.formatEther(receipt.gasUsed.mul(receipt.effectiveGasPrice))} ETH`;
      blockNumberText.textContent = `🔢 Block #: ${receipt.blockNumber}`;

      form.reset();
      batchLookup.value      = "";
      previewBox.style.display = "none";
      currentProductId       = null;
      locInput.value         = "";
      console.log("✅ Manufacturing process completed.");
    } catch (err) {
      const reason = err?.data?.data?.reason || err.message;
      console.error("❌ Blockchain Error:", reason);
      alert("❌ Failed to submit manufacturing data: " + reason);
    }
  });

  // Revert batch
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

        revertResultDiv.style.display = "block";
        revertStatusText.innerHTML    =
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

  function getStatusLabel(code) {
    const statuses = ["Caught", "InTransit", "Processed", "Packaged", "Delivered"];
    return statuses[code] || "Unknown";
  }
});
