document.addEventListener("DOMContentLoaded", async () => {
  console.log("📌 Admin Dashboard Loaded");

  if (!window.contractReady) {
    console.error("❌ Contract not ready");
    return;
  }

  await window.contractReady;

  fetchUsers();
  fetchProductStats();
  fetchLogs();
  fetchTotalGasFees();

  document.getElementById("userForm").addEventListener("submit", registerOrUpdateUser);
  document.getElementById("activateBtn").addEventListener("click", () => changeUserStatus(true));
  document.getElementById("deactivateBtn").addEventListener("click", () => changeUserStatus(false));
  document.getElementById("removeBtn").addEventListener("click", removeUser);
});

async function registerOrUpdateUser(e) {
  e.preventDefault();
  const address = document.getElementById("userAddress").value.trim();
  const role = parseInt(document.getElementById("userRole").value);
  const name = document.getElementById("userName").value.trim();
  const org = document.getElementById("userOrg").value.trim();

  if (!ethers.utils.isAddress(address)) return alert("❗ Invalid wallet address.");

  try {
    const user = await window.contract.getRawUser(address);
    const currentRole = parseInt(user[0]);

    if (currentRole === 0) {
      // Not registered yet
      const tx = await window.contract.registerUser(address, role, name, org);
      await tx.wait();
      alert("✅ User registered.");
    } else {
      // Already registered – update role
      const tx = await window.contract.updateUserRole(address, role);
      await tx.wait();
      alert("✅ User role updated.");
    }

    clearForm();
    fetchUsers();
  } catch (err) {
    console.error("❌ Register/Update failed:", err);
    alert("❌ Failed to register or update user.");
  }
}

/** 🟢 Change User Status (Activate / Deactivate) */
async function changeUserStatus(activate = true) {
  const address = document.getElementById("userAddress").value.trim();
  if (!ethers.utils.isAddress(address)) return alert("❗ Invalid wallet address.");

  try {
    const tx = activate
      ? await window.contract.activateUser(address)
      : await window.contract.deactivateUser(address);
    await tx.wait();
    alert(`✅ User ${activate ? "activated" : "deactivated"}.`);
    clearForm();
    fetchUsers();
  } catch (err) {
    console.error("❌ Status change failed:", err);
    alert("❌ Could not change user status.");
  }
}

async function removeUser() {
  const address = document.getElementById("userAddress").value.trim();
  if (!ethers.utils.isAddress(address)) return alert("❗ Invalid wallet address.");

  try {
    const tx = await window.contract.removeUser(address);
    await tx.wait();
    alert("🗑️ User removed successfully.");
    clearForm();
    fetchUsers();
  } catch (err) {
    console.error("❌ Remove failed:", err);
    alert("❌ Failed to remove user.");
  }
}

async function fetchUsers() {
  const tbody = document.getElementById("userTableBody");
  tbody.innerHTML = "";

  try {
    const users = await window.contract.getAllUsers();
    for (const user of users) {
      const isActive = user.isActive;
      const row = document.createElement("tr");
      row.innerHTML = `
        <td>${user.userAddress}</td>
        <td>${getRoleName(user.role)}</td>
        <td>${user.name}</td>
        <td>${user.organization}</td>
        <td>
          <span class="status-indicator ${isActive ? "verified" : "pending"}"></span>
          <span class="status-text">${isActive ? "Active" : "Inactive"}</span>
        </td>
        <td>
          <button class="neon-btn small" onclick="loadUser('${user.userAddress}')">Edit</button>
        </td>
      `;
      tbody.appendChild(row);
    }
  } catch (err) {
    console.error("❌ Error fetching users:", err);
    tbody.innerHTML = "<tr><td colspan='6'>Error loading users</td></tr>";
  }
}

// Populate form with selected user
window.loadUser = async (address) => {
  try {
    const user = await window.contract.getRawUser(address);
    document.getElementById("userAddress").value = address;
    document.getElementById("userRole").value = user[0];
    document.getElementById("userName").value = user[2];
    document.getElementById("userOrg").value = user[3];
  } catch (err) {
    console.error("❌ Failed to load user for editing:", err);
  }
};

async function fetchProductStats() {
  try {
    const count = await window.contract.productCount();
    let inProgress = 0;
    let lastTimestamp = 0;

    for (let i = 1; i <= count; i++) {
      try {
        const valid = await window.contract.isValidProduct(i);
        if (!valid) {
          console.warn(`⚠️ Product ID ${i} is not valid, skipping.`);
          continue;
        }

        const product = await window.contract.getProduct(i);
        if (parseInt(product[4]) < 4) inProgress++;
        if (parseInt(product[3]) > lastTimestamp) {
          lastTimestamp = parseInt(product[3]);
        }
      } catch (err) {
        console.warn(`⚠️ Product ID ${i} fetch failed:`, err.message || err);
        continue;
      }
    }

    document.getElementById("totalTx").textContent = count.toString();
    document.getElementById("pendingTx").textContent = inProgress.toString();
    document.getElementById("lastVerified").textContent =
      lastTimestamp > 0 ? new Date(lastTimestamp * 1000).toLocaleString() : "-";
  } catch (err) {
    console.error("❌ Error fetching product stats:", err);
  }
}

async function fetchLogs() {
  const container = document.getElementById("systemLogs");
  container.innerHTML = "";

  try {
    const logs = await window.contract.getLogs();
    for (const log of logs) {
      const div = document.createElement("div");
      div.className = "log-item";
      div.innerHTML = `
        <p class="log-message">${log.message}</p>
        <p class="log-timestamp">${new Date(log.timestamp * 1000).toLocaleString()}</p>
      `;
      container.appendChild(div);
    }
  } catch (err) {
    console.warn("⚠️ Logs not available:", err);
    container.innerHTML = "<p class='log-message'>No logs available.</p>";
  }
}

// Utility Functions
function getRoleName(role) {
  const map = ["None", "Fisherman", "Transportation", "Manufacturer", "Supplier", "Retailer", "Admin"];
  return map[role] || "Unknown";
}

function clearForm() {
  document.getElementById("userForm").reset();
}

async function fetchTotalGasFees() {
  const gasContainer = document.getElementById("totalGasUsed");
  if (!gasContainer) return;

  gasContainer.textContent = "Loading...";

  try {
    const count = await window.contract.productCount();
    const provider = window.contract.provider;
    let totalGas = ethers.BigNumber.from(0);

    for (let i = 1; i <= count; i++) {
      const filter = window.contract.filters.ProductUpdated(i);
      const events = await window.contract.queryFilter(filter, 0, "latest");

      for (const evt of events) {
        const tx = await provider.getTransaction(evt.transactionHash);
        const receipt = await provider.getTransactionReceipt(evt.transactionHash);
        if (receipt && tx) {
          const gasCost = receipt.gasUsed.mul(tx.gasPrice);
          totalGas = totalGas.add(gasCost);
        }
      }
    }

    gasContainer.textContent = `${ethers.utils.formatEther(totalGas)} ETH`;
  } catch (err) {
    console.error("❌ Error fetching gas fees:", err);
    gasContainer.textContent = "Error";
  }
}
