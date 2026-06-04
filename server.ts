import express from "express";
import path from "path";
import fs from "fs";
import { exec } from "child_process";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type, FunctionDeclaration } from "@google/genai";
import dotenv from "dotenv";
import AdmZip from "adm-zip";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "20mb" }));
app.use(express.urlencoded({ extended: true, limit: "20mb" }));

const CONFIG_FILE = path.join(process.cwd(), "jarvis_config.json");

interface LocalConfig {
  active_provider: "gemini" | "openai" | "deepseek";
  active_model: string;
  gemini_api_key?: string;
  openai_api_key?: string;
  deepseek_api_key?: string;
}

function getConfig(): LocalConfig {
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      const data = fs.readFileSync(CONFIG_FILE, "utf-8");
      return JSON.parse(data);
    } catch {
      // Ignore reading error, return default
    }
  }
  return {
    active_provider: "gemini",
    active_model: "gemini-3.5-flash",
    gemini_api_key: "",
    openai_api_key: "",
    deepseek_api_key: ""
  };
}

function saveConfig(cfg: LocalConfig) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), "utf-8");
}

// Helper: DuckDuckGo Search API/HTML scraper
async function searchWebDDG(query: string): Promise<string> {
  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const response = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36"
      }
    });
    if (!response.ok) throw new Error("DuckDuckGo returned " + response.status);
    const html = await response.text();
    const regex = /<a class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
    const matches: string[] = [];
    let match;
    while ((match = regex.exec(html)) !== null && matches.length < 5) {
      const cleanSnippet = match[1]
        .replace(/<[^>]*>/g, "")
        .replace(/\s+/g, " ")
        .trim();
      matches.push(cleanSnippet);
    }
    if (matches.length > 0) {
      return matches.join("\n\n");
    }
    return `DuckDuckGo results for "${query}": Found relevant links. Please consult the search page directly or try browsing the specific URL.`;
  } catch (error: any) {
    return `DuckDuckGo Search Failed: ${error.message}`;
  }
}

// Helper: Download a remote URL onto local workspace
async function downloadFileFromUrl(url: string, filename: string): Promise<string> {
  try {
    const safeName = path.basename(filename);
    const response = await fetch(url);
    if (!response.ok) throw new Error("Status " + response.status);
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    fs.writeFileSync(safeName, buffer);
    return `Successfully downloaded URL '${url}' and saved file to local workspace: '${safeName}'`;
  } catch (error: any) {
    return `Download Failed: ${error.message}`;
  }
}

// Dynamic recursive listing of workspace files
function getWorkspaceFiles(dir: string, baseDir: string = dir): any[] {
  let results: any[] = [];
  if (!fs.existsSync(dir)) return results;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(baseDir, fullPath);
    
    // Skip heavy configuration and environment artifacts
    if (
      entry.name.startsWith(".") ||
      entry.name === "node_modules" ||
      entry.name === "dist" ||
      entry.name === "yarn.lock" ||
      entry.name === "package-lock.json" ||
      entry.name === "jarvis_config.json"
    ) {
      continue;
    }
    
    if (entry.isDirectory()) {
      results = results.concat(getWorkspaceFiles(fullPath, baseDir));
    } else if (entry.isFile()) {
      const stats = fs.statSync(fullPath);
      results.push({
        name: relPath,
        size: stats.size,
        language: path.extname(entry.name).slice(1) || "txt"
      });
    }
  }
  return results;
}

// --- API ENDPOINTS ---

// Server state check
app.get("/api/status", (req, res) => {
  const cfg = getConfig();
  const provider = cfg.active_provider;
  
  const env_key = provider === "gemini" ? process.env.GEMINI_API_KEY :
                  provider === "openai" ? process.env.OPENAI_API_KEY :
                  process.env.DEEPSEEK_API_KEY;

  res.json({
    active_provider: provider,
    active_model: cfg.active_model,
    gemini_api_key_configured: !!(cfg.gemini_api_key || process.env.GEMINI_API_KEY),
    openai_api_key_configured: !!cfg.openai_api_key,
    deepseek_api_key_configured: !!cfg.deepseek_api_key,
    has_env_key: !!env_key
  });
});

// Sync configuration keys and model settings
app.post("/api/save_config", (req, res) => {
  try {
    const { active_provider, active_model, gemini_api_key, openai_api_key, deepseek_api_key } = req.body;
    const cfg = getConfig();
    
    cfg.active_provider = active_provider || cfg.active_provider;
    cfg.active_model = active_model || cfg.active_model;
    if (gemini_api_key !== undefined) cfg.gemini_api_key = gemini_api_key;
    if (openai_api_key !== undefined) cfg.openai_api_key = openai_api_key;
    if (deepseek_api_key !== undefined) cfg.deepseek_api_key = deepseek_api_key;
    
    saveConfig(cfg);
    res.json({ success: true, status: cfg });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// File catalogues
app.get("/api/files", (req, res) => {
  try {
    const files = getWorkspaceFiles(process.cwd());
    files.sort((a, b) => a.name.localeCompare(b.name));
    res.json(files);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Read file contents
app.get("/api/file_content", (req, res) => {
  try {
    const { name } = req.query;
    if (!name || typeof name !== "string" || name.includes("..") || path.isAbsolute(name)) {
      return res.status(400).send("Invalid filename query");
    }
    const fullPath = path.join(process.cwd(), name);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).send("File not found");
    }
    const content = fs.readFileSync(fullPath, "utf-8");
    res.send(content);
  } catch (error: any) {
    res.status(500).send(error.message);
  }
});

// Write / Save file contents manually
app.post("/api/save_file", (req, res) => {
  try {
    const { name, content } = req.body;
    if (!name || typeof name !== "string" || name.includes("..") || path.isAbsolute(name)) {
      return res.status(400).json({ error: "Invalid filename target" });
    }
    const fullPath = path.join(process.cwd(), name);
    const parentDir = path.dirname(fullPath);
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }
    fs.writeFileSync(fullPath, content || "", "utf-8");
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Delete a file manually from the project manager
app.post("/api/delete_file", (req, res) => {
  try {
    const { name } = req.body;
    if (!name || typeof name !== "string" || name.includes("..") || path.isAbsolute(name)) {
      return res.status(400).json({ error: "Invalid filename target" });
    }
    const fullPath = path.join(process.cwd(), name);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: "File not found" });
    }
    fs.unlinkSync(fullPath);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Download a single file from workspace
app.get("/api/download_file", (req, res) => {
  try {
    const { name } = req.query;
    if (!name || typeof name !== "string" || name.includes("..") || path.isAbsolute(name)) {
      return res.status(400).send("Invalid filename target");
    }
    const fullPath = path.join(process.cwd(), name);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).send("File not found");
    }
    res.download(fullPath, path.basename(name));
  } catch (error: any) {
    res.status(500).send("Error serving file download: " + error.message);
  }
});

// Upload a single file (Base64 or plain content) securely into workspace
app.post("/api/upload_file", (req, res) => {
  try {
    const { name, content, encoding } = req.body;
    if (!name || typeof name !== "string" || name.includes("..") || path.isAbsolute(name)) {
      return res.status(400).json({ error: "Invalid filename target" });
    }
    const fullPath = path.join(process.cwd(), name);
    const parentDir = path.dirname(fullPath);
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }
    if (encoding === "base64") {
      const buffer = Buffer.from(content, "base64");
      fs.writeFileSync(fullPath, buffer);
    } else {
      fs.writeFileSync(fullPath, content || "", "utf-8");
    }
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Create and serve zip bundle of entire project (excluding dotfiles, node_modules, and build outputs)
app.get("/api/zip_project", (req, res) => {
  try {
    const zip = new AdmZip();
    const workspaceFiles = getWorkspaceFiles(process.cwd());
    for (const file of workspaceFiles) {
      const fullPath = path.join(process.cwd(), file.name);
      const zipPath = path.dirname(file.name) === "." ? "" : path.dirname(file.name);
      zip.addLocalFile(fullPath, zipPath);
    }
    const willSendBuffer = zip.toBuffer();
    res.set({
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="jarvis_project_workspace.zip"`,
      "Content-Length": willSendBuffer.length
    });
    res.send(willSendBuffer);
  } catch (error: any) {
    res.status(500).send("Failed to construct project zip: " + error.message);
  }
});

// Execute sandbox bash terminals
app.post("/api/execute_cmd", (req, res) => {
  try {
    const { command } = req.body;
    if (!command) {
      return res.status(400).json({ error: "No shell command specified" });
    }
    
    // Execute inside standard container bash/sh
    exec(command, { cwd: process.cwd() }, (err, stdout, stderr) => {
      res.json({
        status: err ? (err.code || 1) : 0,
        output: (stdout || "") + "\n" + (stderr || "")
      });
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Definitions of tool schemas
const toolCreateFile: FunctionDeclaration = {
  name: "create_file",
  description: "Создает или записывает файл в рабочем каталоге с указанным содержимым.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING, description: "Имя файла с относительным путем (например: src/index.css или utils.js)" },
      content: { type: Type.STRING, description: "Полный код, разметка или текст для записи" },
      reason: { type: Type.STRING, description: "Зачем создается или обновляется этот файл" }
    },
    required: ["name", "content"]
  }
};

const toolSearchWeb: FunctionDeclaration = {
  name: "search_web",
  description: "Ищет информацию в глобальной поисковой сети (новости, статьи, доки).",
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: { type: Type.STRING, description: "Запрос для поисковой системы DuckDuckGo / Google" }
    },
    required: ["query"]
  }
};

const toolOpenBrowser: FunctionDeclaration = {
  name: "open_browser",
  description: "Открывает адрес веб-страницы в браузере или отображает пользователю во фрейме.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      url: { type: Type.STRING, description: "URL-адрес сайта (обязательно начинается с https://)" },
      purpose: { type: Type.STRING, description: "Зачем нужно просмотреть эту страницу" }
    },
    required: ["url"]
  }
};

const toolDownloadFile: FunctionDeclaration = {
  name: "download_file",
  description: "Скачивает внешний медиа или текстовый файл по веб-ссылке в рабочий каталог.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      url: { type: Type.STRING, description: "Прямая веб-ссылка для скачивания файла" },
      filename: { type: Type.STRING, description: "Имя файла под которым его сохранить" }
    },
    required: ["url", "filename"]
  }
};

const toolReadFile: FunctionDeclaration = {
  name: "read_file",
  description: "Считывает полное содержимое указанного текстового файла из рабочего каталога.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING, description: "Имя файла с относительным путем (например: src/App.tsx или index.html)" }
    },
    required: ["name"]
  }
};

const toolListFiles: FunctionDeclaration = {
  name: "list_files",
  description: "Отображает список всех отслеживаемых файлов в рабочем каталоге проекта.",
  parameters: {
    type: Type.OBJECT,
    properties: {},
    required: []
  }
};

const toolDeleteFile: FunctionDeclaration = {
  name: "delete_file",
  description: "Удаляет указанный файл из рабочего каталога.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING, description: "Имя файла с относительным путем (например: test_tmp.js)" }
    },
    required: ["name"]
  }
};

const toolRunCommand: FunctionDeclaration = {
  name: "run_command",
  description: "ОПАСНЫЙ системный вызов: запуск bash/terminal команд. Требует явного одобрения от пользователя в интерфейсе.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      command: { type: Type.STRING, description: "Командная строка для выполнения на ПК (например: npm run build, python test.py, node server.js)" },
      reason: { type: Type.STRING, description: "Обоснование системной необходимости этой терминальной операции" }
    },
    required: ["command"]
  }
};

// Conversational Chat with AI Model
app.post("/api/chat", async (req, res) => {
  const { messages } = req.body;
  
  const cfg = getConfig();
  const provider = cfg.active_provider;
  const model = cfg.active_model || "gemini-3.5-flash";
  
  const apiKey = provider === "gemini" ? (cfg.gemini_api_key || process.env.GEMINI_API_KEY) :
                 provider === "openai" ? cfg.openai_api_key :
                 cfg.deepseek_api_key;
  
  if (!apiKey) {
    return res.status(200).json({ error: "API_KEY_REQUIRED" });
  }

  // GEMINI DIRECT PIPELINE
  if (provider === "gemini") {
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build"
          }
        }
      });
      
      // Structure standard convo content array
      const convo: any[] = messages.map((m: any) => {
        const role = m.role === "assistant" ? "model" : m.role;
        const parts = m.parts.map((p: any) => {
          if (p.content !== undefined) {
            return { text: p.content };
          }
          if (p.function_call) {
            return {
              functionCall: {
                name: p.function_call.name,
                args: p.function_call.args,
                id: p.function_call.id
              },
              thoughtSignature: p.thought_signature || p.thoughtSignature || p.function_call.thought_signature || p.function_call.thoughtSignature
            };
          }
          if (p.function_response) {
            return {
              functionResponse: {
                name: p.function_response.name,
                response: p.function_response.response,
                id: p.function_response.id
              }
            };
          }
          return null;
        }).filter(Boolean);
        return { role, parts };
      });
      
      const SYSTEM_INSTRUCTION = `
Ты Джарвис — локальный ИИ-помощник, наделенный инструментами работы с рабочим каталогом.
Твоя цель — помогать пользователю анализировать файлы, писать код, выполнять команды сборки и серфить по вебу.
Ты ведешь диалог исключительно на русском языке, общаешься четко, воодушевленно и технически грамотно.
Используй предоставленные функции-инструменты при любом подходящем запросе. Если задача многоэтапная — вызывай функции поочерредно.
Всегда комментируй свои намерения, перед тем как вызвать инструмент.
Для чтения локальных текстовых файлов ВСЕГДА используй безопасную встроенную функцию 'read_file', а для получения списка файлов в рабочей директории — 'list_files', вместо запуска терминала или утилиты 'cat' через 'run_command'.
`;

      let activeTurn = true;
      let modelReplyText = "";
      let pendingRunCommand: any = null;
      let safeLogs: any[] = [];
      
      const geminiConfig = {
        systemInstruction: SYSTEM_INSTRUCTION,
        tools: [{
          functionDeclarations: [
            toolCreateFile,
            toolReadFile,
            toolListFiles,
            toolDeleteFile,
            toolSearchWeb,
            toolOpenBrowser,
            toolDownloadFile,
            toolRunCommand
          ]
        }],
        temperature: 0.3
      };
      
      let loopCount = 0;
      // Safety limit to avoid infinite tool loops
      while (activeTurn && loopCount < 8) {
        loopCount++;
        const response = await ai.models.generateContent({
          model,
          contents: convo,
          config: geminiConfig
        });
        
        const candidate = response.candidates?.[0];
        const resContent = candidate?.content;
        
        if (resContent) {
          convo.push(resContent);
        }
        
        if (response.text) {
          modelReplyText = response.text;
        }
        
        const functionCalls = response.functionCalls;
        if (functionCalls && functionCalls.length > 0) {
          let hasUnsafe = false;
          const functionResponses: any[] = [];
          
          for (const call of functionCalls) {
            const fName = call.name;
            const fArgs = call.args as any;
            const fId = call.id;
            
            if (fName === "run_command") {
              pendingRunCommand = {
                name: fName,
                args: fArgs,
                id: fId
              };
              hasUnsafe = true;
            } else {
              // Execute safe commands synchronously during conversational turn
              let resultMsg = "";
              try {
                if (fName === "create_file") {
                  const fileName = fArgs.name;
                  const fileContent = fArgs.content;
                  const fullPath = path.join(process.cwd(), fileName);
                  const parentDir = path.dirname(fullPath);
                  if (!fs.existsSync(parentDir)) {
                    fs.mkdirSync(parentDir, { recursive: true });
                  }
                  fs.writeFileSync(fullPath, fileContent, "utf-8");
                  resultMsg = `Successfully created file ${fileName}`;
                  safeLogs.push({ type: "file", message: resultMsg });
                } else if (fName === "read_file") {
                  const fileName = fArgs.name;
                  if (!fileName || fileName.includes("..") || path.isAbsolute(fileName)) {
                    resultMsg = "Error: Invalid path or unsafe file read operation disallowed.";
                  } else {
                    const fullPath = path.join(process.cwd(), fileName);
                    if (!fs.existsSync(fullPath)) {
                      resultMsg = `Error: File not found at '${fileName}'`;
                    } else {
                      resultMsg = fs.readFileSync(fullPath, "utf-8");
                      safeLogs.push({ type: "file", message: `Read contents of file: ${fileName}` });
                    }
                  }
                } else if (fName === "list_files") {
                  const filesList = getWorkspaceFiles(process.cwd());
                  resultMsg = filesList.map(f => `- ${f.name} (${f.size} bytes, language: ${f.language})`).join("\n");
                  safeLogs.push({ type: "file", message: `Listed ${filesList.length} workspace files` });
                } else if (fName === "delete_file") {
                  const fileName = fArgs.name;
                  if (!fileName || fileName.includes("..") || path.isAbsolute(fileName)) {
                    resultMsg = "Error: Invalid path or unsafe file delete operation disallowed.";
                  } else {
                    const fullPath = path.join(process.cwd(), fileName);
                    if (!fs.existsSync(fullPath)) {
                      resultMsg = `Error: File not found at '${fileName}'`;
                    } else {
                      fs.unlinkSync(fullPath);
                      resultMsg = `Successfully deleted file ${fileName}`;
                      safeLogs.push({ type: "file", message: resultMsg });
                    }
                  }
                } else if (fName === "search_web") {
                  const query = fArgs.query;
                  resultMsg = await searchWebDDG(query);
                  safeLogs.push({ type: "api", message: `Web search for: "${query}" completed.` });
                } else if (fName === "open_browser") {
                  const url = fArgs.url;
                  resultMsg = `Successfully browser navigated URL: ${url}. Rendered dynamic frame target.`;
                  safeLogs.push({ type: "api", message: `Navigated to URL: ${url}` });
                } else if (fName === "download_file") {
                  const url = fArgs.url;
                  const filename = fArgs.filename;
                  resultMsg = await downloadFileFromUrl(url, filename);
                  safeLogs.push({ type: "file", message: resultMsg });
                } else {
                  resultMsg = "Error: Unrecognized safe helper utility.";
                }
              } catch (e: any) {
                resultMsg = `Error in safe tool execution (${fName}): ${e.message}`;
                safeLogs.push({ type: "error", message: resultMsg });
              }
              
              functionResponses.push({
                name: fName,
                response: { result: resultMsg },
                id: fId
              });
            }
          }
          
          if (hasUnsafe) {
            activeTurn = false;
          } else {
            convo.push({
              role: "user",
              parts: functionResponses.map(fr => ({
                functionResponse: fr
              }))
            });
          }
        } else {
          activeTurn = false;
        }
      }
      
      // Serialize conversational records back to matching client interface
      const history = convo.map(c => {
        const role = c.role === "model" ? "assistant" : c.role;
        const parts = c.parts.map((p: any) => {
          if (p.text !== undefined) {
             return { content: p.text };
          }
          if (p.functionCall) {
            return {
              function_call: {
                name: p.functionCall.name,
                args: p.functionCall.args,
                id: p.functionCall.id,
                thought_signature: p.thoughtSignature
              }
            };
          }
          if (p.functionResponse) {
            return {
              function_response: {
                name: p.functionResponse.name,
                response: p.functionResponse.response,
                id: p.functionResponse.id
              }
            };
          }
          return null;
        }).filter(Boolean);
        return { role, parts };
      });
      
      res.json({
        text: modelReplyText,
        safe_logs: safeLogs,
        pending_run_command: pendingRunCommand,
        history
      });
      
    } catch (err: any) {
      console.error("Gemini Chat Pipeline Error:", err);
      res.status(500).json({ error: err.message, history: messages });
    }
  } else {
    // PROXY CLIENT PIPELINE (OPENAI / DEEPSEEK SHIM)
    try {
      const url = provider === "deepseek" ? "https://api.deepseek.com/chat/completions" : "https://api.openai.com/v1/chat/completions";
      
      // Map standard unified history state schema to OpenAI standard messages array
      const openaiMsgs = messages.map((m: any) => {
        const oRole = m.role === "model" ? "assistant" : m.role;
        let content = "";
        
        m.parts.forEach((p: any) => {
          if (p.content !== undefined) {
            content += p.content;
          }
        });
        return { role: oRole, content };
      });
      
      openaiMsgs.unshift({
        role: "system",
        content: "Ты Джарвис — локальный ИИ-помощник ПК. Ты ведешь диалог исключительно на русском языке, общаешься четко и лаконично. Помогай пользователю кодить, организовывать файлы и отвечать на технические вопросы."
      });
      
      const payload: any = {
        model,
        messages: openaiMsgs
      };
      
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`
        },
        body: JSON.stringify(payload)
      });
      
      if (!response.ok) {
        const errMsg = await response.text();
        throw new Error(`API Service ${provider} failed (${response.status}): ${errMsg}`);
      }
      
      const resJson = (await response.json()) as any;
      const responseText = resJson.choices?.[0]?.message?.content || "";
      
      const updatedHistory = [...messages, {
        role: "assistant",
        parts: [{ content: responseText }]
      }];
      
      res.json({
        text: responseText,
        safe_logs: [],
        pending_run_command: null,
        history: updatedHistory
      });
      
    } catch (err: any) {
      console.error(`${provider.toUpperCase()} Chat Pipeline Error:`, err);
      res.status(500).json({ error: err.message, history: messages });
    }
  }
});

// Setup development server hooks vs static serving
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }
  
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Jarvis Server dynamically started, listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
