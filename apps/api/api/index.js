const { createApp } = require("../dist/app");
const { initDatabase } = require("../dist/db");
const { seedIfEmpty } = require("../dist/db/seed");

let readyPromise = null;

function getApp() {
  if (!readyPromise) {
    readyPromise = (async () => {
      await initDatabase();
      await seedIfEmpty();
      return createApp();
    })();
  }
  return readyPromise;
}

module.exports = async function handler(req, res) {
  const app = await getApp();
  return app(req, res);
};
