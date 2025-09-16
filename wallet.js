document.addEventListener("DOMContentLoaded", async () => {
  console.log("📌 DOM Loaded. Wallet initialization started...");

  const connectBtn = document.getElementById("connectWallet");
  const disconnectBtn = document.getElementById("disconnectWallet");
  const walletStatus = document.getElementById("walletAddress");

  if (!window.ethereum || typeof ethers === "undefined") {
    alert("🚨 MetaMask and Ethers.js are required.");
    return;
  }

  const provider = new ethers.providers.Web3Provider(window.ethereum);

  const currentPage = window.location.pathname.split("/").pop();
  const isTrackingPage = currentPage === "Tracking.html";
  const isDashboard = currentPage.startsWith("dashboard");

  window.contractReady = new Promise(async (resolve, reject) => {
    try {
      const res = await fetch("build/contracts/TunaSupplyChain.json");
      const data = await res.json();
      const network = await provider.getNetwork();
      const CONTRACT_ADDRESS = data.networks[network.chainId]?.address;

      if (!CONTRACT_ADDRESS) {
        return reject(new Error("❌ Contract not deployed on this network."));
      }

      const CONTRACT_ABI = data.abi;
      window.CONTRACT_ABI = CONTRACT_ABI;
      window.CONTRACT_ADDRESS = CONTRACT_ADDRESS;

      const accounts = await provider.send("eth_accounts", []);

      // Check localStorage flag before auto-connecting wallet
      const walletConnectedFlag = localStorage.getItem('walletConnected');
      const storedAddress = localStorage.getItem('connectedAddress');

      if (
        accounts.length > 0 &&
        (isDashboard || isTrackingPage) &&
        walletConnectedFlag === 'true' &&
        storedAddress === accounts[0].toLowerCase()
      ) {
        const signer = provider.getSigner();
        window.contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
        window.contract.signer = signer;
        updateUI(accounts[0], true);
        console.log("ℹ️ Wallet auto-connected:", accounts[0]);

        if (!isTrackingPage) {
          await handleRoleRedirection(accounts[0]);
        }
      } else {
        updateUI(null, false);
        localStorage.removeItem('walletConnected');
        localStorage.removeItem('connectedAddress');
      }

      resolve();

      // 🔄 Handle account switching
      window.ethereum.on("accountsChanged", async (accounts) => {
        if (accounts.length > 0) {
          const signer = provider.getSigner();
          window.contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
          window.contract.signer = signer;
          updateUI(accounts[0], true);
          // Update localStorage on account switch
          localStorage.setItem('walletConnected', 'true');
          localStorage.setItem('connectedAddress', accounts[0].toLowerCase());
          console.log("🔄 Account switched:", accounts[0]);

          if (!isTrackingPage) {
            await handleRoleRedirection(accounts[0]);
          }
        } else {
          updateUI(null, false);
          window.contract = null;
          // Clear localStorage on disconnect
          localStorage.removeItem('walletConnected');
          localStorage.removeItem('connectedAddress');
          console.log("🚪 Wallet disconnected.");
        }
      });
    } catch (err) {
      console.error("❌ Contract loading failed:", err);
      alert("Contract initialization error. Check console.");
      reject(err);
    }
  });

  // 🔌 Manual Connect
  if (connectBtn) {
    connectBtn.addEventListener("click", async () => {
      try {
        await window.ethereum.request({
          method: "wallet_requestPermissions",
          params: [{ eth_accounts: {} }]
        });
        const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });

        const signer = provider.getSigner();
        const address = await signer.getAddress();

        window.contract = new ethers.Contract(window.CONTRACT_ADDRESS, window.CONTRACT_ABI, signer);
        window.contract.signer = signer;
        updateUI(address, true);
        // Set localStorage on manual connect
        localStorage.setItem('walletConnected', 'true');
        localStorage.setItem('connectedAddress', address.toLowerCase());
        console.log("✅ Wallet connected:", address);

        if (!isTrackingPage) {
          await handleRoleRedirection(address);
        }
      } catch (err) {
        console.error("❌ Wallet connection failed:", err);
        alert("MetaMask connection was cancelled or failed.");
      }
    });
  }

  // 🔌 Manual Disconnect
  if (disconnectBtn) {
    disconnectBtn.addEventListener("click", () => {
      window.contract = null;
      updateUI(null, false);
      // Clear localStorage on manual disconnect
      localStorage.removeItem('walletConnected');
      localStorage.removeItem('connectedAddress');
      console.log("✅ Wallet disconnected.");

      window.location.href = "LandingPage.html";
    });
  }
});

function updateUI(walletAddress, isConnected) {
  const connectBtn = document.getElementById("connectWallet");
  const disconnectBtn = document.getElementById("disconnectWallet");
  const walletStatus = document.getElementById("walletAddress");

  if (isConnected) {
    connectBtn?.style && (connectBtn.style.display = "none");
    disconnectBtn?.style && (disconnectBtn.style.display = "inline-block");
    walletStatus && (walletStatus.innerText = `Wallet: ${walletAddress}`);
  } else {
    connectBtn?.style && (connectBtn.style.display = "inline-block");
    disconnectBtn?.style && (disconnectBtn.style.display = "none");
    walletStatus && (walletStatus.innerText = "Wallet Not Connected");
  }
}

async function handleRoleRedirection(address) {
  try {
    const user = await window.contract.getRawUser(address);
    const role = parseInt(user[0]);
    const isActive = user[1];

    if (!isActive) {
      alert("Your account is not activated yet.");
      return;
    }

    const roleToPage = {
      1: "dashboard_fisherman.html",
      2: "dashboard_transportation.html",
      3: "dashboard_manufacturer.html",
      4: "dashboard_supplier.html",
      5: "dashboard_retailer.html",
      6: "dashboard_admin.html"
    };

    const target = roleToPage[role];
    const current = window.location.pathname.split("/").pop();

    if (target && current !== target) {
      window.location.href = target;
    }
  } catch (err) {
    console.error("⚠️ Failed to fetch user role:", err);
  }
}
