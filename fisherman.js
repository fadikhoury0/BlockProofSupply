document.addEventListener("DOMContentLoaded", async () => {
  console.log("📌 DOM Loaded. Initializing fisherman dashboard…");

  // ——— Map Picker Logic ———
  let map, marker;
  const pickerBtn = document.getElementById("locationPickerBtn");
  const mapModal  = document.getElementById("mapModal");
  const mapDiv    = document.getElementById("mapContainer");
  const closeBtn  = document.getElementById("mapClose");
  const locInput  = document.getElementById("location");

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

  // ——— Existing Contract Logic ———
  const form             = document.getElementById("tunaBatchForm");
  const resultDiv        = document.getElementById("batchResult");
  const resultText       = document.getElementById("batchIdResult");
  const costText         = document.getElementById("transactionCostResult");
  const revertBtn        = document.getElementById("revertButton");
  const revertInput      = document.getElementById("revertBatchId");
  const revertResultDiv  = document.getElementById("revertResult");
  const revertStatusText = document.getElementById("revertStatus");

  if (!form) {
    console.error("❌ Tuna batch form not found.");
    return;
  }

  try {
    await window.contractReady;
    if (!window.contract || !window.contract.signer)
      throw new Error("Contract not initialized.");
    console.log("✅ Contract ready for use.");
  } catch (err) {
    alert("🚨 Wallet or contract not initialized. Please try again.");
    return;
  }

  form.addEventListener("submit", async e => {
    e.preventDefault();
    console.log("📨 Form submitted");

    const fd            = new FormData(form);
    const fishType      = fd.get("fishType");
    const location      = fd.get("location");
    const fishSize      = fd.get("fishSize");
    const catchTime     = fd.get("catchTime");
    const fishingMethod = fd.get("fishingMethod");
    const vesselName    = fd.get("vesselName");
    const fishGrade     = fd.get("fishGrade");
    const weather       = fd.get("weather");

    if (!fishType || !location || !fishSize || !catchTime ||
        !fishingMethod || !vesselName || !fishGrade || !weather) {
      return alert("🚨 Please fill out all fields.");
    }

    const gradeInt = parseInt(fishGrade);
    if (isNaN(gradeInt) || gradeInt < 1 || gradeInt > 10) {
      return alert("🚫 Fish Grade must be a number between 1 and 10.");
    }

    try {
      const signer      = window.contract.signer;
      const userAddress = await signer.getAddress();
      const userDetails = await window.contract.getUserDetails(userAddress);
      if (parseInt(userDetails[0]) !== 1) {
        return alert("⛔ Only Fisherman can access this page.");
      }

      const batchId     = `BATCH-${Date.now()}`;
      const metadata    = `Size: ${fishSize}kg | Hunt Date: ${catchTime} | Vessel: ${vesselName} | Method: ${fishingMethod} | Grade: ${gradeInt}/10 | Weather: ${weather}`;
      const temperature = "4°C";

      const tx      = await window.contract.createProduct(
        batchId,
        fishType,
        metadata,
        location,
        temperature
      );
      const receipt = await tx.wait();

      resultDiv.style.display = "block";
      resultText.innerHTML = `
        📦 Batch ID: ${batchId}<br>
        📜 Tx: ${receipt.transactionHash}<br>
        🔢 Block: ${receipt.blockNumber}
      `;
      costText.innerHTML = `💰 Gas: ${ethers.utils.formatEther(
        receipt.gasUsed.mul(receipt.effectiveGasPrice)
      )} ETH`;

      form.reset();
      console.log("✅ Tuna batch successfully submitted.");
    } catch (err) {
      console.error("❌ Blockchain error:", err);
      alert("❌ Failed to submit tuna batch. Check console.");
    }
  });

  if (revertBtn) {
    revertBtn.addEventListener("click", async () => {
      const batchId = revertInput.value.trim();
      if (!batchId) return alert("🚨 Please enter a valid Batch ID to revert.");

      try {
        const productId = await window.contract.getProductIdByBatch(batchId);
        const tx        = await window.contract.revertProduct(productId);
        const receipt   = await tx.wait();

        revertResultDiv.style.display = "block";
        revertStatusText.innerHTML = `
          ✅ Batch reverted successfully!<br>
          📜 Tx: ${receipt.transactionHash}<br>
          🔢 Block: ${receipt.blockNumber}<br>
          💰 Gas: ${ethers.utils.formatEther(
            receipt.gasUsed.mul(receipt.effectiveGasPrice)
          )} ETH
        `;
        console.log("✅ Batch reverted:", batchId);
      } catch (err) {
        console.error("❌ Revert failed:", err);
        alert("❌ Revert operation failed. Check console for details.");
      }
    });
  }
});
