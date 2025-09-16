document.addEventListener("DOMContentLoaded", async () => {
  const qrContainer = document.getElementById("qrCodeContainer");
  const noQrNotice = document.getElementById("noQrNotice");

  // Create dynamic container to hold all QR codes
  const qrList = document.createElement("div");
  qrList.id = "qrList";
  qrList.style.display = "flex";
  qrList.style.flexWrap = "wrap";
  qrList.style.gap = "2rem";
  qrList.style.marginTop = "2rem";
  qrContainer.appendChild(qrList);

  try {
    const host = window.location.hostname;
    const provider = new ethers.providers.JsonRpcProvider(`http://${host}:7545`);

    // Load ABI and deployed address
    const res = await fetch("build/contracts/TunaSupplyChain.json");
    const data = await res.json();
    const network = await provider.getNetwork();
    const contractAddress = data.networks[network.chainId]?.address;

    if (!contractAddress) throw new Error("❌ Smart contract not deployed on this network.");

    const contract = new ethers.Contract(contractAddress, data.abi, provider);

    const ids = await contract.getAllProductIds();
    console.log("📦 Scanning", ids.length, "products...");

    let foundQr = false;

    for (let i = ids.length - 1; i >= 0; i--) {
      const id = ids[i];
      const isValid = await contract.isValidProduct(id);
      if (!isValid) continue;

      const product = await contract.getProduct(id);
      const status = parseInt(product[4]); // Status
      const batchId = product[1];

      if (status === 4) {
        try {
          const qrUrl = await contract.getQrCode(batchId);
          if (!qrUrl || qrUrl.trim() === "") continue;

          foundQr = true;

          // Rebuild QR link in case stored value is invalid (optional)
          const finalUrl = `http://${host}:5500/Tracking.html?batchId=${batchId}`;

          // QR Card
          const entry = document.createElement("div");
          entry.style.textAlign = "center";
          entry.style.padding = "1rem";
          entry.style.background = "rgba(255, 255, 255, 0.05)";
          entry.style.borderRadius = "12px";

          const canvas = document.createElement("canvas");
          await QRCode.toCanvas(canvas, finalUrl, { width: 180 });

          const label = document.createElement("p");
          label.innerHTML = `
            <strong>Batch:</strong> ${batchId}<br>
            <a href="${finalUrl}" class="highlight-text">View Tuna Journey</a>
          `;

          entry.appendChild(canvas);
          entry.appendChild(label);
          qrList.appendChild(entry);
        } catch (err) {
          console.warn(`⚠️ Skipped batch ${batchId} due to QR error`, err);
        }
      }
    }

    if (foundQr) {
      qrContainer.style.display = "block";
      noQrNotice.style.display = "none";
    } else {
      console.log("ℹ️ No QR codes found for delivered batches.");
    }

  } catch (err) {
    console.error("❌ QR code loading failed:", err);
    alert("Failed to load QR codes. See console for details.");
  }
});
