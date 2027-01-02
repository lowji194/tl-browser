#!/usr/bin/env node
// TL Browser MCP Stdio Server (zero dependencies, JSON-RPC 2.0 over stdio)
// Bridges Codex / Antigravity / Claude Desktop to the authenticated loopback
// control bridge inside the running Chromium binary.

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import readline from "node:readline";

const LOCK_FILE = "mcp_bridge.json";

function parseArgs(argv) {
  let dataDir = process.env.CRB_DATA_DIR || "";
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--data-dir" && argv[i + 1]) {
      dataDir = argv[++i];
    }
  }
  return { dataDir };
}

const { dataDir } = parseArgs(process.argv.slice(2));

function readEndpoint() {
  if (!dataDir) {
    throw new Error("Thiếu --data-dir hoặc biến môi trường CRB_DATA_DIR.");
  }
  const lockPath = path.join(dataDir, LOCK_FILE);
  if (!fs.existsSync(lockPath)) {
    throw new Error("Chưa bật điều khiển MCP trong trình duyệt (không thấy mcp_bridge.json).");
  }
  const data = JSON.parse(fs.readFileSync(lockPath, "utf8"));
  if (!data.port || !data.token) {
    throw new Error("Tệp kết nối MCP không hợp lệ.");
  }
  return data;
}

function callBridge(tool, args = {}) {
  const { port, token } = readEndpoint();
  const payload = JSON.stringify({ tool, args });
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: "/",
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
          Authorization: `Bearer ${token}`,
        },
        timeout: 20000,
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            resolve(parsed);
          } catch (e) {
            reject(new Error(`Phản hồi không phải JSON: ${e.message}`));
          }
        });
      }
    );
    req.on("timeout", () => { req.destroy(); reject(new Error("Bridge timeout.")); });
    req.on("error", (err) => reject(new Error(`Không kết nối được trình duyệt: ${err.message}`)));
    req.write(payload);
    req.end();
  });
}

// Tool catalog: 8 Banana-compatible bab_* tools + full Chromium/CDP/Network/Testing tools.
const TOOLS = [
  // 8 compatible bab_* tools
  {
    name: "bab_list_profiles",
    description: "List browser sessions/profiles and whether each is accessible.",
    inputSchema: { type: "object", properties: {} },
    map: () => ["list_profiles", {}],
  },
  {
    name: "bab_list_tabs",
    description: "List open tabs across permitted sessions (supports os_profile_dir or all_os_profiles).",
    inputSchema: {
      type: "object",
      properties: {
        profile_id: { type: "string", description: "Optional session/container ID filter." },
        os_profile_dir: { type: "string", description: "Optional OS Chromium profile folder (e.g. 'Default', 'Profile 1')." },
        all_os_profiles: { type: "boolean", description: "List tabs from all open OS Chromium profiles." },
      },
    },
    map: (a) => ["list_tabs", a],
  },
  {
    name: "bab_open_url",
    description: "Open a URL inside a specific session/profile.",
    inputSchema: {
      type: "object",
      properties: {
        profile_id: { type: "string" },
        os_profile_dir: { type: "string", description: "Optional OS Chromium profile folder (e.g. 'Default', 'Profile 1')." },
        url: { type: "string" },
      },
      required: ["url"],
    },
    map: (a) => ["open_url", a],
  },
  {
    name: "bab_read_page",
    description: "Read page title, URL, visible text, and interactive element refs.",
    inputSchema: {
      type: "object",
      properties: { tab_id: { type: "string" } },
    },
    map: (a) => ["read_page", a],
  },
  {
    name: "bab_click",
    description: "Click an element by CSS selector on a tab.",
    inputSchema: {
      type: "object",
      properties: { tab_id: { type: "string" }, selector: { type: "string" } },
      required: ["selector"],
    },
    map: (a) => ["click", a],
  },
  {
    name: "bab_fill",
    description: "Fill an input/textarea by CSS selector on a tab.",
    inputSchema: {
      type: "object",
      properties: { tab_id: { type: "string" }, selector: { type: "string" }, value: { type: "string" } },
      required: ["selector", "value"],
    },
    map: (a) => ["fill", a],
  },
  {
    name: "bab_translate_text",
    description: "Local placeholder for translating text without sending private data externally.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string" }, target_lang: { type: "string" } },
      required: ["text"],
    },
    map: (a) => ["translate_text", a],
  },
  {
    name: "bab_hibernate_tabs",
    description: "Hibernate idle background tabs while protecting active, loading, and audio tabs.",
    inputSchema: { type: "object", properties: {} },
    map: () => ["hibernate_tabs", {}],
  },

  // Full OS profile management (Default, Profile 1, Profile 2, ...)
  {
    name: "crb_list_os_profiles",
    description: "List OS-level Chromium profiles (Default, Profile 1, ...) with loaded/open window counts.",
    inputSchema: { type: "object", properties: {} },
    map: () => ["list_os_profiles", {}],
  },
  {
    name: "crb_open_os_profile",
    description: "Open or switch to an OS-level Chromium profile window (requires full_control).",
    inputSchema: {
      type: "object",
      properties: {
        profile_dir: { type: "string", description: "Profile folder name (e.g. 'Default', 'Profile 1')." },
        always_create: { type: "boolean", description: "Open a new window even if already open." },
        url: { type: "string", description: "Optional URL to open in that profile." },
      },
      required: ["profile_dir"],
    },
    map: (a) => ["open_os_profile", a],
  },
  {
    name: "crb_create_os_profile",
    description: "Create a new OS-level Chromium profile (requires full_control).",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        icon_index: { type: "number" },
        open_window: { type: "boolean" },
        url: { type: "string" },
      },
      required: ["name"],
    },
    map: (a) => ["create_os_profile", a],
  },

  // Full session & proxy control
  {
    name: "crb_manage_proxies",
    description: "Manage saved proxies: list, add, activate, or delete (requires full_control).",
    inputSchema: {
      type: "object",
      properties: {
        op: { type: "string", enum: ["list", "add", "activate", "delete"] },
        proxy: { type: "string", description: "Proxy string for op='add' (http/socks5 host:port[:user:pass])." },
        label: { type: "string" },
        activate: { type: "boolean" },
        id: { type: "string", description: "Saved proxy ID for activate/delete." },
      },
      required: ["op"],
    },
    map: (a) => ["manage_proxies", a],
  },
  {
    name: "crb_create_profile",
    description: "Create a new isolated session (requires full_control).",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        icon: { type: "string" },
        color: { type: "string" },
        domain: { type: "string" },
        proxy: { type: "string" },
        in_memory: { type: "boolean" },
        ai_allowed: { type: "boolean" },
      },
      required: ["name"],
    },
    map: (a) => ["create_profile", a],
  },
  {
    name: "crb_update_profile",
    description: "Update session metadata, proxy, or AI permission (requires full_control).",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        name: { type: "string" },
        icon: { type: "string" },
        color: { type: "string" },
        proxy: { type: "string" },
        ai_allowed: { type: "boolean" },
      },
      required: ["id"],
    },
    map: (a) => ["update_profile", a],
  },
  {
    name: "crb_delete_profile",
    description: "Delete a session (requires full_control).",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
    map: (a) => ["delete_profile", a],
  },
  {
    name: "crb_get_proxy_policy",
    description: "Read current main proxy policy and exception lists (credentials masked).",
    inputSchema: { type: "object", properties: {} },
    map: () => ["get_proxy_policy", {}],
  },
  {
    name: "crb_set_proxy_policy",
    description: "Set main proxy mode (direct/proxy/auto_switch), server, and exception lists.",
    inputSchema: {
      type: "object",
      properties: {
        mode: { type: "string" },
        proxy: { type: "string" },
        direct_exceptions: { type: "array", items: { type: "string" } },
        proxy_exceptions: { type: "array", items: { type: "string" } },
      },
      required: ["mode"],
    },
    map: (a) => ["set_proxy_policy", a],
  },

  // Full tab & DOM automation
  {
    name: "crb_tab_action",
    description: "Control a tab: activate, close, reload, back, forward, navigate.",
    inputSchema: {
      type: "object",
      properties: {
        tab_id: { type: "string" },
        action: { type: "string" },
        url: { type: "string" },
      },
      required: ["action"],
    },
    map: (a) => ["tab_action", a],
  },
  {
    name: "crb_page_action",
    description: "Perform scroll, press_key, select_option, or hover on a tab.",
    inputSchema: {
      type: "object",
      properties: {
        tab_id: { type: "string" },
        action: { type: "string" },
        selector: { type: "string" },
        value: { type: "string" },
        dy: { type: "number" },
      },
      required: ["action"],
    },
    map: (a) => ["page_action", a],
  },
  {
    name: "crb_eval_js",
    description: "Evaluate JavaScript in a tab's isolated control world.",
    inputSchema: {
      type: "object",
      properties: { tab_id: { type: "string" }, expression: { type: "string" } },
      required: ["expression"],
    },
    map: (a) => ["eval_js", a],
  },
  {
    name: "crb_screenshot",
    description: "Capture a real PNG screenshot (base64) of a tab via native CDP.",
    inputSchema: {
      type: "object",
      properties: { tab_id: { type: "string" } },
    },
    map: (a) => ["screenshot", a],
  },

  // Live network listener & full raw CDP
  {
    name: "crb_network_start",
    description: "Enable live network request listener on a tab.",
    inputSchema: {
      type: "object",
      properties: { tab_id: { type: "string" } },
    },
    map: (a) => ["network_start", a],
  },
  {
    name: "crb_network_requests",
    description: "List captured network requests (filterable by URL, method, status, seq).",
    inputSchema: {
      type: "object",
      properties: {
        tab_id: { type: "string" },
        url_filter: { type: "string" },
        method: { type: "string" },
        status: { type: "number" },
        since_seq: { type: "number" },
      },
    },
    map: (a) => ["network_requests", a],
  },
  {
    name: "crb_network_body",
    description: "Fetch the response body of a captured network request by request_id.",
    inputSchema: {
      type: "object",
      properties: { tab_id: { type: "string" }, request_id: { type: "string" } },
      required: ["request_id"],
    },
    map: (a) => ["network_body", a],
  },
  {
    name: "crb_network_clear",
    description: "Clear captured network requests for a tab.",
    inputSchema: {
      type: "object",
      properties: { tab_id: { type: "string" } },
    },
    map: (a) => ["network_clear", a],
  },
  {
    name: "crb_cdp_send",
    description: "Send any raw Chromium DevTools Protocol command directly to a tab.",
    inputSchema: {
      type: "object",
      properties: {
        tab_id: { type: "string" },
        method: { type: "string" },
        params: { type: "object" },
      },
      required: ["method"],
    },
    map: (a) => ["cdp_send", a],
  },
  {
    name: "crb_browser_cdp_send",
    description: "Send any browser-level Chromium DevTools Protocol command (Browser.*, Target.*, Storage.*, IO.*, Fetch.*) — requires full_control.",
    inputSchema: {
      type: "object",
      properties: {
        method: { type: "string" },
        params: { type: "object" },
      },
      required: ["method"],
    },
    map: (a) => ["browser_cdp_send", a],
  },
  {
    name: "crb_browser_cdp_events",
    description: "Read buffered browser-level CDP events (requires full_control).",
    inputSchema: {
      type: "object",
      properties: {
        method: { type: "string" },
        since_seq: { type: "number" },
      },
    },
    map: (a) => ["browser_cdp_events", a],
  },
  {
    name: "crb_cdp_events",
    description: "Read buffered CDP events for a tab.",
    inputSchema: {
      type: "object",
      properties: {
        tab_id: { type: "string" },
        method: { type: "string" },
        since_seq: { type: "number" },
      },
    },
    map: (a) => ["cdp_events", a],
  },
  {
    name: "crb_console_logs",
    description: "Read captured console logs for a tab.",
    inputSchema: {
      type: "object",
      properties: { tab_id: { type: "string" } },
    },
    map: (a) => ["console_logs", a],
  },

  // Cookies, storage, rules, workflows, audit, status
  {
    name: "crb_cookies",
    description: "Get, set, or clear cookies inside a tab's isolated session.",
    inputSchema: {
      type: "object",
      properties: {
        tab_id: { type: "string" },
        op: { type: "string", enum: ["get", "set", "clear"] },
        name: { type: "string" },
        value: { type: "string" },
        url: { type: "string" },
        domain: { type: "string" },
        path: { type: "string" },
        urls: { type: "array", items: { type: "string" } },
      },
      required: ["op"],
    },
    map: (a) => ["cookies", a],
  },
  {
    name: "crb_clear_storage",
    description: "Clear storage data for an origin inside a tab's isolated session.",
    inputSchema: {
      type: "object",
      properties: { tab_id: { type: "string" }, origin: { type: "string" } },
    },
    map: (a) => ["clear_storage", a],
  },
  {
    name: "crb_rules",
    description: "List, add, or delete automatic session routing rules.",
    inputSchema: {
      type: "object",
      properties: {
        op: { type: "string", enum: ["list", "add", "delete"] },
        id: { type: "string" },
        pattern: { type: "string" },
        action: { type: "string" },
        container_id: { type: "string" },
      },
      required: ["op"],
    },
    map: (a) => ["rules", a],
  },
  {
    name: "crb_workflows",
    description: "List, run, or stop session automation workflows.",
    inputSchema: {
      type: "object",
      properties: { op: { type: "string", enum: ["list", "run", "stop"] }, id: { type: "string" } },
      required: ["op"],
    },
    map: (a) => ["workflows", a],
  },
  {
    name: "crb_audit_log",
    description: "Return masked MCP audit log entries.",
    inputSchema: { type: "object", properties: {} },
    map: () => ["audit_log", {}],
  },
  {
    name: "crb_status",
    description: "Return MCP bridge runtime status and counters.",
    inputSchema: { type: "object", properties: {} },
    map: () => ["status", {}],
  },
];

const TOOL_MAP = new Map(TOOLS.map((t) => [t.name, t]));

function writeMsg(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    return;
  }
  const { id, method, params } = req;
  if (method === "notifications/initialized" || id === undefined) {
    return;
  }
  try {
    if (method === "initialize") {
      writeMsg({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "tlbrowser-mcp", version: "1.0.0" },
        },
      });
      return;
    }
    if (method === "ping") {
      writeMsg({ jsonrpc: "2.0", id, result: {} });
      return;
    }
    if (method === "tools/list") {
      writeMsg({
        jsonrpc: "2.0",
        id,
        result: {
          tools: TOOLS.map(({ name, description, inputSchema }) => ({
            name,
            description,
            inputSchema,
          })),
        },
      });
      return;
    }
    if (method === "tools/call") {
      const name = params?.name;
      const spec = TOOL_MAP.get(name);
      if (!spec) {
        writeMsg({
          jsonrpc: "2.0",
          id,
          result: {
            isError: true,
            content: [{ type: "text", text: JSON.stringify({ ok: false, error: { code: "NOT_FOUND", message: `Unknown tool: ${name}` } }) }],
          },
        });
        return;
      }
      const [bridgeTool, bridgeArgs] = spec.map(params?.arguments || {});
      const resp = await callBridge(bridgeTool, bridgeArgs);
      if (name === "crb_screenshot" && resp?.ok && typeof resp?.result?.data === "string") {
        const bytes = Buffer.from(resp.result.data, "base64").length;
        writeMsg({
          jsonrpc: "2.0",
          id,
          result: {
            isError: false,
            content: [
              { type: "image", data: resp.result.data, mimeType: "image/png" },
              { type: "text", text: JSON.stringify({ ok: true, format: "png", bytes }) },
            ],
          },
        });
        return;
      }
      writeMsg({
        jsonrpc: "2.0",
        id,
        result: {
          isError: !resp?.ok,
          content: [{ type: "text", text: JSON.stringify(resp) }],
        },
      });
      return;
    }
    writeMsg({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
  } catch (err) {
    writeMsg({
      jsonrpc: "2.0",
      id,
      result: {
        isError: true,
        content: [{ type: "text", text: JSON.stringify({ ok: false, error: { code: "BRIDGE_ERROR", message: err.message } }) }],
      },
    });
  }
});
