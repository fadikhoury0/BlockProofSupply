module.exports = {
  networks: {
    development: {
      host: "127.0.0.1",  // Ganache local network
      port: 7545,         // Default Ganache RPC port
      network_id: "1337", // Match your Ganache Network ID
    }
  },
  compilers: {
    solc: {
      version: "0.8.0",  // make sure this matches your current version
      settings: {
        optimizer: {
          enabled: true,
          runs: 100  // you can reduce to 50 or even 10 to make contract smaller
        }
      }
    }
  }
};  