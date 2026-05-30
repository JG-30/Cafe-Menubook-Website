const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { randomUUID } = require("node:crypto");

const port = Number(process.env.PORT) || 3000;
const root = __dirname;
const ordersFile = path.join(root, "orders.json");
let memoryOrders = null;

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml"
};

async function readOrders() {
  if (memoryOrders) return memoryOrders;
  try {
    const data = await fs.readFile(ordersFile, "utf8");
    return JSON.parse(data);
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function writeOrders(orders) {
  memoryOrders = orders;
  try {
    await fs.writeFile(ordersFile, `${JSON.stringify(orders, null, 2)}\n`);
  } catch (error) {
    console.warn(`Could not save orders to disk; keeping them in memory. ${error.code || error.message}`);
  }
}

async function readRequestBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = Buffer.concat(chunks).toString("utf8");
  return body ? JSON.parse(body) : {};
}

function sendJson(response, status, data) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(data));
}

function sendError(response, status, message) {
  sendJson(response, status, { error: message });
}

function getLanAddresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((item) => item && item.family === "IPv4" && !item.internal)
    .map((item) => item.address)
    .filter((address) => !address.startsWith("169.254."))
    .sort((a, b) => {
      const score = (address) => address.startsWith("192.168.56.") ? 1 : 0;
      return score(a) - score(b);
    });
}

function gfMultiply(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i -= 1) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

function makeReedSolomonDivisor(degree) {
  const result = Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i += 1) {
    for (let j = 0; j < degree; j += 1) {
      result[j] = gfMultiply(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMultiply(root, 2);
  }
  return result;
}

function makeReedSolomonRemainder(data, degree) {
  const divisor = makeReedSolomonDivisor(degree);
  const result = Array(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ result.shift();
    result.push(0);
    for (let i = 0; i < degree; i += 1) {
      result[i] ^= gfMultiply(divisor[i], factor);
    }
  }
  return result;
}

function appendBits(bits, value, length) {
  for (let i = length - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1);
}

function createQrCodewords(text) {
  const dataCapacity = 80;
  const eccLength = 20;
  const bytes = Array.from(Buffer.from(text, "utf8"));
  if (bytes.length > 62) {
    throw new Error("QR URL is too long for this simple generator.");
  }

  const bits = [];
  appendBits(bits, 0b0100, 4);
  appendBits(bits, bytes.length, 8);
  for (const byte of bytes) appendBits(bits, byte, 8);
  appendBits(bits, 0, Math.min(4, dataCapacity * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    data.push(bits.slice(i, i + 8).reduce((sum, bit) => (sum << 1) | bit, 0));
  }
  for (let pad = 0xec; data.length < dataCapacity; pad ^= 0xec ^ 0x11) data.push(pad);
  return data.concat(makeReedSolomonRemainder(data, eccLength));
}

function createQrMatrix(text) {
  const version = 4;
  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () => Array(size).fill(false));
  const reserved = Array.from({ length: size }, () => Array(size).fill(false));

  function setModule(x, y, dark, reserve = true) {
    modules[y][x] = dark;
    if (reserve) reserved[y][x] = true;
  }

  function drawFinder(x, y) {
    for (let dy = -1; dy <= 7; dy += 1) {
      for (let dx = -1; dx <= 7; dx += 1) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || xx >= size || yy < 0 || yy >= size) continue;
        const isRing = dx === 0 || dx === 6 || dy === 0 || dy === 6;
        const isCenter = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
        setModule(xx, yy, isRing || isCenter);
      }
    }
  }

  function drawAlignment(cx, cy) {
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        setModule(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  }

  drawFinder(0, 0);
  drawFinder(size - 7, 0);
  drawFinder(0, size - 7);
  drawAlignment(26, 26);

  for (let i = 0; i < size; i += 1) {
    if (!reserved[6][i]) setModule(i, 6, i % 2 === 0);
    if (!reserved[i][6]) setModule(6, i, i % 2 === 0);
  }

  setModule(8, size - 8, true);
  for (let i = 0; i < 8; i += 1) {
    setModule(8, i, false);
    setModule(i, 8, false);
    setModule(size - 1 - i, 8, false);
    setModule(8, size - 1 - i, false);
  }
  for (let i = 8; i < 15; i += 1) {
    setModule(8, size - 15 + i, false);
    setModule(14 - i, 8, false);
  }

  const codewordBits = [];
  for (const byte of createQrCodewords(text)) appendBits(codewordBits, byte, 8);

  let bitIndex = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right -= 1;
    for (let vert = 0; vert < size; vert += 1) {
      const y = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j += 1) {
        const x = right - j;
        if (reserved[y][x]) continue;
        const bit = bitIndex < codewordBits.length ? codewordBits[bitIndex] === 1 : false;
        const mask = (x + y) % 2 === 0;
        modules[y][x] = bit !== mask;
        bitIndex += 1;
      }
    }
    upward = !upward;
  }

  const format = createFormatBits(1, 0);
  for (let i = 0; i <= 5; i += 1) setModule(8, i, ((format >>> i) & 1) !== 0);
  setModule(8, 7, ((format >>> 6) & 1) !== 0);
  setModule(8, 8, ((format >>> 7) & 1) !== 0);
  setModule(7, 8, ((format >>> 8) & 1) !== 0);
  for (let i = 9; i < 15; i += 1) setModule(14 - i, 8, ((format >>> i) & 1) !== 0);
  for (let i = 0; i < 8; i += 1) setModule(size - 1 - i, 8, ((format >>> i) & 1) !== 0);
  for (let i = 8; i < 15; i += 1) setModule(8, size - 15 + i, ((format >>> i) & 1) !== 0);

  return modules;
}

function createFormatBits(errorCorrectionLevel, mask) {
  const data = (errorCorrectionLevel << 3) | mask;
  let remainder = data;
  for (let i = 0; i < 10; i += 1) remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
  return ((data << 10) | remainder) ^ 0x5412;
}

function renderQrSvg(text) {
  const matrix = createQrMatrix(text);
  const border = 4;
  const size = matrix.length + border * 2;
  const rects = [];
  matrix.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) rects.push(`<rect x="${x + border}" y="${y + border}" width="1" height="1"/>`);
    });
  });

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">`,
    `<rect width="100%" height="100%" fill="#fff"/>`,
    `<g fill="#000">${rects.join("")}</g>`,
    `</svg>`
  ].join("");
}

async function handleApi(request, response, url) {
  if (url.pathname === "/api/server-info" && request.method === "GET") {
    const addresses = getLanAddresses();
    sendJson(response, 200, {
      port,
      addresses,
      recommendedUrl: addresses.length ? `http://${addresses[0]}:${port}` : `http://localhost:${port}`
    });
    return;
  }

  if (url.pathname === "/api/orders" && request.method === "GET") {
    sendJson(response, 200, await readOrders());
    return;
  }

  if (url.pathname === "/api/orders" && request.method === "POST") {
    const incoming = await readRequestBody(request);
    if (!incoming.table || !Array.isArray(incoming.items) || incoming.items.length === 0) {
      sendError(response, 400, "Order must include a table and at least one item.");
      return;
    }

    const orders = await readOrders();
    const order = {
      id: randomUUID(),
      table: String(incoming.table),
      customer: String(incoming.customer || "").trim(),
      note: String(incoming.note || "").trim(),
      items: incoming.items,
      total: Number(incoming.total) || 0,
      createdAt: new Date().toISOString(),
      status: "New"
    };

    orders.unshift(order);
    await writeOrders(orders);
    sendJson(response, 201, order);
    return;
  }

  const completeMatch = url.pathname.match(/^\/api\/orders\/([^/]+)\/complete$/);
  if (completeMatch && request.method === "POST") {
    const orders = await readOrders();
    const order = orders.find((item) => item.id === completeMatch[1]);
    if (!order) {
      sendError(response, 404, "Order not found.");
      return;
    }
    order.status = "Completed";
    await writeOrders(orders);
    sendJson(response, 200, order);
    return;
  }

  if (url.pathname === "/api/orders/completed" && request.method === "DELETE") {
    const orders = (await readOrders()).filter((order) => order.status !== "Completed");
    await writeOrders(orders);
    sendJson(response, 200, orders);
    return;
  }

  sendError(response, 404, "API route not found.");
}

async function serveStatic(response, pathname) {
  const cleanPath = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(root, cleanPath));
  if (!filePath.startsWith(root)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  try {
    const content = await fs.readFile(filePath);
    response.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream"
    });
    response.end(content);
  } catch (error) {
    if (error.code === "ENOENT") {
      response.writeHead(404);
      response.end("Not found");
      return;
    }
    throw error;
  }
}

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host}`);
    const qrMatch = url.pathname.match(/^\/qr\/table\/(\d+)\.svg$/);
    if (qrMatch) {
      const table = Math.max(1, Math.min(50, Number(qrMatch[1]) || 1));
      let baseUrl = `http://${request.headers.host}`;
      const requestedBase = url.searchParams.get("base");
      if (requestedBase && /^https?:\/\/[^/]+/i.test(requestedBase)) {
        baseUrl = requestedBase.replace(/\/$/, "");
      }
      const targetUrl = `${baseUrl}/?table=${table}#menu`;
      response.writeHead(200, {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "no-store"
      });
      response.end(renderQrSvg(targetUrl));
      return;
    }

    if (url.pathname.startsWith("/api/")) {
      await handleApi(request, response, url);
      return;
    }
    await serveStatic(response, decodeURIComponent(url.pathname));
  } catch (error) {
    console.error(error);
    sendError(response, 500, "Server error.");
  }
});

server.listen(port, () => {
  const addresses = getLanAddresses().map((address) => `http://${address}:${port}`);

  console.log(`Cafe menu server running on http://localhost:${port}`);
  if (addresses.length) console.log(`Wi-Fi/table QR address: ${addresses[0]}`);
});
