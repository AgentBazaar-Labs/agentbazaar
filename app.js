import { ethers } from "https://cdn.jsdelivr.net/npm/ethers@6.13.4/+esm";

// Demo agents: any ENS name works; address + avatar resolve live from mainnet.
const AGENTS = [
  { ens: "vitalik.eth", skill: "Research & protocol summaries", price: 5 },
  { ens: "ens.eth", skill: "ENS name management", price: 2 },
  { ens: "uniswap.eth", skill: "Swap routing quotes", price: 1 },
  { ens: "brantly.eth", skill: "Sign-in-with-Ethereum audits", price: 3 },
];

const mainnet = new ethers.JsonRpcProvider("https://ethereum-rpc.publicnode.com");
const $ = (id) => document.getElementById(id);

const DOMAIN = { name: "AgentBazaar", version: "1", chainId: 1 };
const TYPES = {
  JobOrder: [
    { name: "agent", type: "address" },
    { name: "agentName", type: "string" },
    { name: "task", type: "string" },
    { name: "priceUsdc", type: "uint256" }, // 6 decimals
    { name: "deadline", type: "uint256" },
    { name: "nonce", type: "uint256" },
  ],
};

// ?demo forces a throwaway key even if a wallet is installed.
const useWallet = window.ethereum && !location.search.includes("demo");
let signer = null;
let current = null;
let signed = null;

async function renderAgents() {
  $("agents").innerHTML = AGENTS.map((a, i) => `
    <div class="agent">
      <img id="av${i}" alt="">
      <strong>${a.ens}</strong>
      <span>${a.skill}</span>
      <code id="ad${i}">resolving…</code>
      <span>${a.price} USDC / job</span>
      <button data-i="${i}">Hire</button>
    </div>`).join("");
  $("agents").querySelectorAll("button").forEach((b) => (b.onclick = () => pick(+b.dataset.i)));
  await Promise.all(AGENTS.map(async (a, i) => {
    try {
      a.address = await mainnet.resolveName(a.ens);
      $(`ad${i}`).textContent = a.address ?? "not resolved";
      const avatar = await mainnet.getAvatar(a.ens);
      if (avatar) $(`av${i}`).src = avatar;
    } catch {
      $(`ad${i}`).textContent = a.address ?? "ENS lookup failed";
    }
  }));
}

function pick(i) {
  current = AGENTS[i];
  $("order").hidden = false;
  $("o-agent").textContent = current.ens;
  $("o-price").value = current.price;
  $("out").textContent = "—";
  $("verify").hidden = true;
  $("verdict").textContent = "";
  $("order").scrollIntoView({ behavior: "smooth" });
}

async function connect() {
  if (useWallet) {
    signer = await new ethers.BrowserProvider(window.ethereum).getSigner();
  } else {
    // No wallet installed: use a throwaway key so the flow is still demoable.
    signer = ethers.Wallet.createRandom();
  }
  const addr = await signer.getAddress();
  const name = await mainnet.lookupAddress(addr).catch(() => null);
  $("me").textContent = `${name ?? addr}${useWallet ? "" : " (demo key)"}`;
}
$("connect").onclick = connect;

$("sign").onclick = async () => {
  if (!signer) await connect();
  if (!current.address) return ($("verdict").textContent = "Agent ENS name did not resolve");
  const task = $("o-task").value.trim();
  if (!task) return ($("verdict").textContent = "Describe the task first");
  const order = {
    agent: current.address,
    agentName: current.ens,
    task,
    priceUsdc: ethers.parseUnits(String($("o-price").value || 0), 6),
    deadline: BigInt(Math.floor(Date.now() / 1000) + 3600),
    nonce: BigInt(ethers.hexlify(ethers.randomBytes(8))),
  };
  const signature = await signer.signTypedData(DOMAIN, TYPES, order);
  signed = { order, signature, buyer: await signer.getAddress() };
  $("out").textContent = JSON.stringify(signed, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2);
  $("verify").hidden = false;
  $("verdict").textContent = "";
};

// What the agent runs before accepting work: recover signer, check deadline and recipient.
$("verify").onclick = async () => {
  const { order, signature, buyer } = signed;
  const recovered = ethers.verifyTypedData(DOMAIN, TYPES, order, signature);
  const fresh = order.deadline > BigInt(Math.floor(Date.now() / 1000));
  const forMe = (await mainnet.resolveName(order.agentName)) === order.agent;
  const ok = recovered === buyer && fresh && forMe;
  $("verdict").textContent = ok
    ? `✅ Valid order from ${recovered}. Agent accepts the job.`
    : `❌ Rejected (signer ok: ${recovered === buyer}, fresh: ${fresh}, ENS match: ${forMe})`;
};

renderAgents();
