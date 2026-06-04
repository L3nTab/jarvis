import { useState, useEffect, useRef } from "react";
import { 
  Settings, 
  HardDrive, 
  Terminal, 
  ArrowRight, 
  Loader2, 
  Sparkles, 
  ShieldAlert, 
  FileCode, 
  Save, 
  RefreshCw, 
  Clock, 
  Eye, 
  X, 
  Check, 
  Lock, 
  AlertTriangle,
  Play,
  Upload,
  Download,
  MessageSquare,
  FolderOpen,
  Trash2,
  Plus,
  ArrowUpRight,
  HelpCircle,
  Code,
  FileText,
  LayoutGrid
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import { motion, AnimatePresence } from "motion/react";
import { ChatMessage, ConsoleEvent, FileEntry, WorkspaceStatus, PendingCommand } from "./types";

export default function App() {
  // Global States
  const [activeTab, setActiveTab] = useState<"assistant" | "files" | "console" | "settings">("assistant");
  const [fileSearchQuery, setFileSearchQuery] = useState("");
  const [newFileName, setNewFileName] = useState("");
  const [isCreatingFile, setIsCreatingFile] = useState(false);

  const [status, setStatus] = useState<WorkspaceStatus>({
    active_provider: "gemini",
    active_model: "gemini-3.5-flash",
    gemini_api_key_configured: false,
    openai_api_key_configured: false,
    deepseek_api_key_configured: false,
    has_env_key: false
  });
  
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [logs, setLogs] = useState<ConsoleEvent[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      parts: [
        {
          content: "🤖 Приветствую! Я твой полноценный локальный ИИ-ассистент **Джарвис**, живущий в веб-окружении этой песочницы.\n\nВсе мои системные инструменты полностью готовы:\n\n- 📝 **Редактирование файлов**: создаю, считываю и перезаписываю файлы на лету\n- 💻 **Запуск терминала**: выполняю bash-команды на сервере (с твоим одобрением!)\n- 🔍 **Веб-поиск**: ищу информацию по сети через DuckDuckGo\n- 📥 **Скачивание файлов**: загружаю любые внешние скрипты и медиа\n\nДавай сделаем что-нибудь классное! Задай мне задачу 👇"
        }
      ]
    }
  ]);
  
  const [inputMessage, setInputMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [currentModelChoice, setCurrentModelChoice] = useState("gemini-3.5-flash");
  const [currentProviderChoice, setCurrentProviderChoice] = useState<"gemini" | "openai" | "deepseek">("gemini");
  
  // Modal Keys Input state
  const [geminiKeyInput, setGeminiKeyInput] = useState("");
  const [openaiKeyInput, setOpenaiKeyInput] = useState("");
  const [deepseekKeyInput, setDeepseekKeyInput] = useState("");
  
  // Custom interactive code editor preview popup
  const [activeEditingFile, setActiveEditingFile] = useState<string | null>(null);
  const [editorValue, setEditorValue] = useState("");
  
  // Terminal Custom Quick Exec state
  const [customTerminalCommand, setCustomTerminalCommand] = useState("");
  const [terminalIsRunning, setTerminalIsRunning] = useState(false);
  
  // Chat auto-scroll reference
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Drag and drop / local file system interaction states
  const [isDraggingOverFiles, setIsDraggingOverFiles] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Broad robust drag and drop file upload handler
  const handleFileUpload = async (file: File) => {
    try {
      setIsLoading(true);
      addLog("file", `Инициализация загрузки файла: ${file.name} (${file.size} байт)...`);
      
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = async () => {
        try {
          const result = reader.result as string;
          const base64Data = result.split(',')[1];
          
          const res = await fetch("/api/upload_file", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: file.name,
              content: base64Data,
              encoding: "base64"
            })
          });
          
          if (res.ok) {
            addLog("success", `Железо синхронизировано! Файл успешно загружен: ${file.name}`);
            refreshFiles();
          } else {
            const data = await res.json();
            throw new Error(data.error || "Неизвестная ошибка на сервере");
          }
        } catch (innerErr: any) {
          addLog("error", `Не удалось сохранить файл: ${innerErr.message}`);
        }
      };
    } catch (err: any) {
      addLog("error", `Ошибка при чтении файла: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOverFiles(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOverFiles(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOverFiles(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      for (let i = 0; i < e.dataTransfer.files.length; i++) {
        handleFileUpload(e.dataTransfer.files[i]);
      }
    }
  };
  
  // Model Select Multi-Mapping
  const PROVIDER_MODELS = {
    gemini: [
      { id: "gemini-3.5-flash", name: "Gemini 3.5 Flash (Рекомендуемый / Быстрый)" },
      { id: "gemini-3.1-pro-preview", name: "Gemini 3.1 Pro (Глубокий разум)" }
    ],
    openai: [
      { id: "gpt-4o-mini", name: "GPT-4o Mini (Шустрый / Энергичный)" },
      { id: "gpt-4o", name: "GPT-4o (Флагманский разум OpenAI)" }
    ],
    deepseek: [
      { id: "deepseek-chat", name: "DeepSeek V4 / V3 Chat (deepseek-chat) - Диалог и Код" },
      { id: "deepseek-reasoner", name: "DeepSeek R1 / V4 Reasoner (deepseek-reasoner) - Рассуждения" }
    ]
  };

  // Safe Console logger
  const addLog = (type: ConsoleEvent["type"], message: string) => {
    const newLog: ConsoleEvent = {
      id: Math.random().toString(36).substring(7),
      timestamp: new Date().toLocaleTimeString(),
      type,
      message
    };
    setLogs((prev) => [...prev.slice(-120), newLog]);
  };

  // Check backend server state & credentials
  const refreshStatus = async () => {
    try {
      const res = await fetch("/api/status");
      if (!res.ok) throw new Error("Status API returned failure");
      const data: WorkspaceStatus = await res.json();
      setStatus(data);
      setCurrentProviderChoice(data.active_provider);
      setCurrentModelChoice(data.active_model);
      addLog("api", `Статус системы синхронизирован. Провайдер: ${data.active_provider.toUpperCase()}`);
    } catch {
      addLog("error", "Не удалось связаться с бэкенд-сервером Jarvis. Запуск в офлайн-режиме.");
    }
  };

  // Sync workspace files
  const refreshFiles = async () => {
    try {
      const res = await fetch("/api/files");
      if (!res.ok) throw new Error();
      const data: FileEntry[] = await res.json();
      setFiles(data);
      addLog("file", `Файловое дерево каталога успешно обновлено. Файлов найдено: ${data.length}`);
    } catch {
      addLog("error", "Сбой при чтении файлового каталога разработки.");
    }
  };

  // Save changes done in code editor manually
  const saveFileContent = async () => {
    if (!activeEditingFile) return;
    try {
      const res = await fetch("/api/save_file", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: activeEditingFile, content: editorValue })
      });
      if (!res.ok) throw new Error();
      addLog("file", `Локальный файл сохранен на диск: ${activeEditingFile}`);
      setActiveEditingFile(null);
      refreshFiles();
    } catch {
       addLog("error", `Произошла ошибка при ручном сохранении файла: ${activeEditingFile}`);
    }
  };

  // Request file preview contents
  const openFileContent = async (name: string) => {
    try {
      const res = await fetch(`/api/file_content?name=${encodeURIComponent(name)}`);
      if (!res.ok) throw new Error();
      const content = await res.text();
      setEditorValue(content);
      setActiveEditingFile(name);
      addLog("file", `Файл успешно открыт для редактирования: ${name}`);
    } catch {
       addLog("error", `Сбой при чтении содержимого файла: ${name}`);
    }
  };

  // Execute general bash terminal scripts from the quick widget
  const executeTerminal = async (customCommand?: string) => {
    const cmd = customCommand || customTerminalCommand;
    if (!cmd.trim()) return;
    setTerminalIsRunning(true);
    addLog("cmd", `Запуск терминала: "${cmd}"...`);
    
    try {
      const res = await fetch("/api/execute_cmd", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command: cmd })
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      
      const lines = data.output.split("\n");
      lines.forEach((l: string) => {
        if (l.trim()) {
          addLog(data.status === 0 ? "success" : "error", `[Терминал]: ${l}`);
        }
      });
      addLog("success", `Команда завершена с кодом возврата: ${data.status}`);
      if (!customCommand) setCustomTerminalCommand("");
      refreshFiles();
    } catch {
      addLog("error", "Ошибка при выполнении системного вызова терминала.");
    } finally {
      setTerminalIsRunning(false);
    }
  };

  // Submit credentials/config settings panel
  const handleSaveSettings = async () => {
    try {
      const payload = {
        active_provider: currentProviderChoice,
        active_model: currentModelChoice,
        gemini_api_key: geminiKeyInput.trim() || undefined,
        openai_api_key: openaiKeyInput.trim() || undefined,
        deepseek_api_key: deepseekKeyInput.trim() || undefined
      };
      
      const res = await fetch("/api/save_config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error();
      addLog("api", `Конфигурация провайдера успешно сохранена.`);
      setIsSettingsOpen(false);
      refreshStatus();
    } catch {
      addLog("error", "Сбой при передаче ключей настроек на бэкенд.");
    }
  };

  // Primary LLM Query Routine
  const handleSendMessage = async (customHistory?: ChatMessage[]) => {
    const finalHistory = customHistory || messages;
    if (finalHistory.length === 0) return;
    
    setIsLoading(true);
    addLog("api", "Отправлен запрос ИИ-ассистенту. Ожидание расчетов...");
    
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: finalHistory })
      });
      
      let data;
      try {
        data = await res.json();
      } catch (e) {
        throw new Error("Не удалось прочитать ответ сервера");
      }
      
      if (!res.ok) {
        throw new Error(data?.error || "Неизвестная ошибка сервера");
      }
      
      if (data.error === "API_KEY_REQUIRED") {
        addLog("error", "Требуется авторизация! Пожалуйста, укажите API-ключ в настройках.");
        setIsSettingsOpen(true);
        setIsLoading(false);
        return;
      }
      
      if (data.safe_logs && data.safe_logs.length > 0) {
        data.safe_logs.forEach((logItem: any) => {
          const lType = logItem.type || "success";
          addLog(lType, `[ИИ Инструмент]: ${logItem.message}`);
          
          // Also if it's a browser navigation URL, let's try to open it in a new tab!
          if (logItem.message && logItem.message.includes("Navigated to URL:")) {
            const match = logItem.message.match(/https?:\/\/[^\s]+/);
            if (match) {
              const url = match[0];
              try {
                window.open(url, "_blank");
              } catch (e) {
                // Ignore popup blocker errors
              }
            }
          }
        });
      }
      
      if (data.history) {
        setMessages(data.history);
      } else if (data.text) {
        setMessages((prev) => [...prev, { role: "assistant", parts: [{ content: data.text }] }]);
      }
      
      addLog("api", "ИИ-ассистент успешно вернул ответ.");
      refreshFiles();
    } catch (err: any) {
      addLog("error", `Ошибка связи с ИИ: ${err.message}`);
      const isQuotaExceeded = err.message && (
        err.message.includes("429") || 
        err.message.includes("quota") || 
        err.message.includes("limit") || 
        err.message.includes("RESOURCE_EXHAUSTED") ||
        err.message.includes("exhausted")
      );
      
      const errMsg = isQuotaExceeded
        ? "⚠️ **Превышен лимит запросов к ИИ (Gemini API 429 / Quota Exceeded)**\n\nВстроенный демонстрационный ключ Gemini API исчерпал свою квоту запросов.\n\n### Как это исправить моментально?\n1. Нажмите на синюю кнопку **[⚙️ ИИ ПРОВАЙДЕР]** в правом верхнем углу.\n2. Переключите провайдер на любой удобный или укажите свой собственный бесплатный/платный API ключ (Google Gemini, OpenAI или DeepSeek).\n3. Нажмите кнопку **«Применить параметры»**, и Jarvis сразу продолжит работу без ограничений!"
        : `❌ **Сбой ИИ-подключения: ${err.message}**\n\nНе удалось получить ответ. Проверьте настройки API ключей или попробуйте запустить запрос снова.`;

      setMessages((prev) => [...prev, {
        role: "assistant",
        parts: [{ content: errMsg }]
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  // Approve and execute terminal operation requested by the model
  const approveModelCommand = async (command: string, callId: string, partIndex: number, messageIndex: number) => {
    addLog("success", `ОДОБРЕНО пользователем: выполнение команды "${command}"`);
    
    // 1. Run command server-side
    let output = "";
    try {
      const res = await fetch("/api/execute_cmd", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command })
      });
      if (res.ok) {
        const data = await res.json();
        output = data.output;
        addLog("success", `Выполнение завершено с кодом ${data.status}`);
      } else {
        output = "Server-side terminal execution failed.";
        addLog("error", output);
      }
    } catch (e: any) {
      output = `Failed to process command: ${e.message}`;
      addLog("error", output);
    }
    
    // 2. Append the response back into messages history for Gemini
    const userFeedback: ChatMessage = {
      role: "user",
      parts: [
        {
          function_response: {
            name: "run_command",
            response: { result: output },
            id: callId
          }
        }
      ]
    };
    
    const nextHistory = [...messages, userFeedback];
    setMessages(nextHistory);
    
    // 3. Clear pending flags by executing next chat call context
    handleSendMessage(nextHistory);
  };

  // Refuse terminal run command requested by the model
  const rejectModelCommand = (callId: string) => {
    addLog("error", "ОТКЛОНЕНО пользователем: выполнение опасной системной команды.");
    
    const userFeedback: ChatMessage = {
      role: "user",
      parts: [
        {
          function_response: {
            name: "run_command",
            response: { result: "Отклонено: Пользователь не разрешил выполнение этой системной команды в своей песочнице." },
            id: callId
          }
        }
      ]
    };
    
    const nextHistory = [...messages, userFeedback];
    setMessages(nextHistory);
    handleSendMessage(nextHistory);
  };

  // User manual chat click input
  const submitUserChat = () => {
    if (!inputMessage.trim() || isLoading) return;
    const userMsg: ChatMessage = {
      role: "user",
      parts: [{ content: inputMessage }]
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInputMessage("");
    handleSendMessage(nextHistory);
  };

  // Custom file helpers
  const createEmptyFile = async (customName?: string) => {
    const targetName = customName || newFileName.trim();
    if (!targetName) return;
    try {
      const res = await fetch("/api/save_file", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: targetName, content: "" })
      });
      if (!res.ok) throw new Error();
      addLog("file", `Успешно создан новый файл: ${targetName}`);
      setNewFileName("");
      setIsCreatingFile(false);
      refreshFiles();
    } catch {
      addLog("error", `Не удалось создать файл: ${targetName}`);
    }
  };

  const deleteWorkspaceFile = async (name: string) => {
    try {
      const res = await fetch("/api/delete_file", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name })
      });
      if (!res.ok) throw new Error();
      addLog("success", `Локальный файл успешно удален из проекта: ${name}`);
      refreshFiles();
    } catch {
      addLog("error", `Не удалось удалить файл: ${name}`);
    }
  };

  // Initial bindings
  useEffect(() => {
    refreshStatus();
    refreshFiles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Quick auto-scroll helper
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  return (
    <div id="jarvis-app" className="bg-[#07070C] text-[#E5E5E5] min-h-screen text-sans flex flex-row font-sans select-none overflow-hidden antialiased">
      
      {/* LEFT SIDEBAR COCKPIT (Fixed/Responsive) */}
      <aside className="w-64 bg-[#0A0A10] border-r border-[#1C1C29] flex flex-col h-screen shrink-0 z-40 relative">
        {/* Glowing atmospheric neon background element */}
        <div className="absolute top-0 left-0 w-32 h-32 bg-[#3B82F6]/5 rounded-full blur-2xl pointer-events-none"></div>
        <div className="absolute bottom-10 right-0 w-24 h-24 bg-[#8B5CF6]/5 rounded-full blur-2xl pointer-events-none"></div>

        {/* LOGO AREA WITH ISOMETRIC 3D CUBE */}
        <div className="p-6 border-b border-[#1C1C29] flex flex-col items-center justify-center gap-2.5 shrink-0 select-none">
          <svg viewBox="0 0 64 64" className="w-14 h-14 text-[#3B82F6] drop-shadow-[0_0_12px_rgba(59,130,246,0.45)] cursor-pointer hover:scale-105 transition-transform duration-300">
            <defs>
              <linearGradient id="cubeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#8B5CF6" />
                <stop offset="100%" stopColor="#3B82F6" />
              </linearGradient>
            </defs>
            {/* Draw beautiful isometric Cube faces */}
            {/* Top Face */}
            <polygon points="32,8 54,19 32,30 10,19" fill="url(#cubeGrad)" opacity="0.85" />
            {/* Left Face */}
            <polygon points="10,19 32,30 32,54 10,43" fill="url(#cubeGrad)" opacity="0.65" />
            {/* Right Face */}
            <polygon points="32,30 54,19 54,43 32,54" fill="url(#cubeGrad)" opacity="0.9" />
            
            {/* Highlighting wireframe effect lines */}
            <polyline points="10,19 32,30 54,19" fill="none" stroke="#FFFFFF" strokeWidth="1" opacity="0.3" />
            <line x1="32" y1="30" x2="32" y2="54" stroke="#FFFFFF" strokeWidth="1" opacity="0.3" />
          </svg>
          <div className="text-center">
            <h1 className="text-xs font-display font-black tracking-[0.3em] text-white uppercase ml-[0.3em] font-medium">
              JARVIS
            </h1>
            <p className="text-[9px] text-gray-500 font-mono tracking-widest uppercase mt-0.5">
              recore.io system
            </p>
          </div>
        </div>

        {/* NAVIGATION TAB CONTROLS */}
        <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
          {/* TAB 1: ASSISTENT */}
          <button
            onClick={() => setActiveTab("assistant")}
            className={`w-full flex items-center justify-between p-3.5 rounded-xl transition-all duration-200 group text-left ${
              activeTab === "assistant"
                ? "bg-[#141423] text-white border border-[#25253F] shadow-[0_4px_20px_rgba(139,92,246,0.06)]"
                : "text-gray-400 hover:text-white hover:bg-[#0D0D17]/40 border border-transparent"
            }`}
          >
            <div className="flex items-center gap-3">
              <MessageSquare className={`w-4 h-4 transition ${
                activeTab === "assistant" ? "text-[#3B82F6]" : "text-gray-500 group-hover:text-white"
              }`} />
              <span className="text-xs font-semibold tracking-wide font-sans">Ассистент</span>
            </div>
            {activeTab === "assistant" ? (
              <span className="w-1.5 h-1.5 rounded-full bg-[#3B82F6] shadow-[0_0_8px_#3B82F6]"></span>
            ) : null}
          </button>

          {/* TAB 2: FILES */}
          <button
            onClick={() => setActiveTab("files")}
            className={`w-full flex items-center justify-between p-3.5 rounded-xl transition-all duration-200 group text-left ${
              activeTab === "files"
                ? "bg-[#141423] text-white border border-[#25253F] shadow-[0_4px_20px_rgba(139,92,246,0.06)]"
                : "text-gray-400 hover:text-white hover:bg-[#0D0D17]/40 border border-transparent"
            }`}
          >
            <div className="flex items-center gap-3">
              <FolderOpen className={`w-4 h-4 transition ${
                activeTab === "files" ? "text-[#3B82F6]" : "text-gray-500 group-hover:text-white"
              }`} />
              <div className="flex flex-col">
                <span className="text-xs font-semibold tracking-wide font-sans leading-none">Файлы</span>
                <span className="text-[8px] text-gray-500 font-mono mt-0.5">Workspace Files</span>
              </div>
            </div>
            <span className="text-[10px] font-mono font-bold bg-[#141423] border border-[#2A2A3D] text-gray-400 rounded-full px-2 py-0.5 scale-90">
              {files.length}
            </span>
          </button>

          {/* TAB 3: CONSOLE */}
          <button
            onClick={() => setActiveTab("console")}
            className={`w-full flex items-center justify-between p-3.5 rounded-xl transition-all duration-200 group text-left ${
              activeTab === "console"
                ? "bg-[#141423] text-white border border-[#25253F] shadow-[0_4px_20px_rgba(139,92,246,0.06)]"
                : "text-gray-400 hover:text-white hover:bg-[#0D0D17]/40 border border-transparent"
            }`}
          >
            <div className="flex items-center gap-3">
              <Terminal className={`w-4 h-4 transition ${
                activeTab === "console" ? "text-amber-400" : "text-gray-500 group-hover:text-white"
              }`} />
              <div className="flex flex-col">
                <span className="text-xs font-semibold tracking-wide font-sans leading-none">Консоль</span>
                <span className="text-[8px] text-gray-500 font-mono mt-0.5">Sandbox Terminal</span>
              </div>
            </div>
            {logs.length > 0 && (
              <span className="text-[9px] font-mono bg-red-950/20 text-red-400 border border-red-900/30 font-bold rounded px-1.5 py-0.2 scale-90 shrink-0">
                {logs.filter(l => l.type === "error").length > 0 ? `⚠️ ${logs.filter(l => l.type === "error").length}` : logs.length}
              </span>
            )}
          </button>

          {/* TAB 4: SETTINGS */}
          <button
            onClick={() => setActiveTab("settings")}
            className={`w-full flex items-center justify-between p-3.5 rounded-xl transition-all duration-200 group text-left ${
              activeTab === "settings"
                ? "bg-[#141423] text-white border border-[#25253F] shadow-[0_4px_20px_rgba(139,92,246,0.06)]"
                : "text-gray-400 hover:text-white hover:bg-[#0D0D17]/40 border border-transparent"
            }`}
          >
            <div className="flex items-center gap-3">
              <Settings className={`w-4 h-4 transition ${
                activeTab === "settings" ? "text-[#3B82F6]" : "text-gray-500 group-hover:text-white"
              }`} />
              <span className="text-xs font-semibold tracking-wide font-sans">Настройки ИИ</span>
            </div>
          </button>
        </nav>

        {/* BOTTOM USER PROFILE CARD */}
        <div className="p-4 border-t border-[#1C1C29] bg-[#07070C] shrink-0 font-sans">
          <div className="flex items-center gap-3 p-2 bg-[#0C0C14]/60 border border-[#161622] rounded-xl">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#8B5CF6] to-[#3B82F6] flex items-center justify-center font-mono font-bold text-xs text-white selection:bg-transparent">
              JV
            </div>
            <div className="min-w-0 flex-1 select-none">
              <h4 className="text-[11px] font-bold text-gray-200 leading-none truncate uppercase tracking-wider">РОБОТ ДЖАРВИС</h4>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <span className="text-[9px] text-emerald-500 font-mono">Онлайн</span>
              </div>
            </div>
            <div className="text-[9px] font-display font-medium text-gray-600 self-center uppercase pr-1">v1.3</div>
          </div>
        </div>
      </aside>

      {/* DETAILED WORKSPACE CONTROL DECK */}
      <div className="flex-1 flex flex-col h-screen overflow-hidden relative">

        {/* METROPOLIS TOP HEADER BAR */}
        <header className="h-20 border-b border-[#1C1C29] bg-[#0A0A10]/95 backdrop-blur-md px-6 flex items-center justify-between shrink-0 z-30 select-none">
          <div className="flex items-center gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-display font-bold text-white tracking-wide uppercase">RECORE.IO / JARVIS WORKSPACE</h2>
                <span className="text-[9px] font-mono leading-none font-black text-[#8B5CF6] border border-[#2F2154] bg-[#160E2A] px-2 py-0.5 rounded">v1.3</span>
              </div>
              <p className="text-[10px] text-gray-500 font-mono mt-0.5">
                Интегрированное рабочее ИИ-окружение для генерации кода, сборки и тестирования в песочнице
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap font-mono">
            {/* Quick Refresh metrics action trigger */}
            <button
              onClick={() => {
                refreshFiles();
                refreshStatus();
                addLog("success", "Запрос синхронизации состояния окружения выполнен вручную.");
              }}
              className="p-2 border border-[#1C1C29] bg-[#101017] hover:bg-[#191926] text-gray-400 hover:text-white rounded-lg transition"
              title="Обновить состояние данных"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            {/* AI Settings Modal dialog button */}
            <button
              onClick={() => setIsSettingsOpen(true)}
              className="flex items-center gap-2 bg-[#101017] hover:bg-[#191926] text-white border border-[#1C1C29] text-xs font-mono px-4 py-2 rounded-lg cursor-pointer transition-all"
            >
              <Settings className="w-3.5 h-3.5 text-[#3B82F6]" />
              <span className="text-[11px] font-semibold text-gray-300">⚙️ ИИ ПРОВАЙДЕР</span>
            </button>

            {/* Provider active status label */}
            <div className="flex items-center gap-2 bg-[#120D1D] border border-[#231A3C] text-gray-300 text-[10.5px] font-mono px-4 py-2 rounded-lg select-all">
              <span className="w-1.5 h-1.5 rounded-full bg-[#8B5CF6] shadow-[0_0_8px_#8B5CF6] animate-pulse"></span>
              <span className="uppercase font-bold tracking-wider text-[#A78BFA]">
                GEMINI: {status.active_model.toUpperCase()}
              </span>
            </div>
          </div>
        </header>

        {/* WORKSPACE TAB VIEWPORT STREAM */}
        <main className="flex-1 bg-[#07070C] overflow-hidden flex flex-col relative">
          
          {/* TAB CONTENT: 1. ASSISTANT CHAT HUB (Exactly matches original layout but redesigned beautifully) */}
          {activeTab === "assistant" && (
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-6 p-6 items-stretch overflow-hidden h-full">
              
              {/* CHAT FRAME COLUMN (2/3 width) */}
              <div className="lg:col-span-2 flex flex-col h-full overflow-hidden">
                <div className="bg-[#0B0B11] border border-[#1C1C29] rounded-2xl flex flex-col h-full overflow-hidden shadow-2xl relative">
                  
                  {/* Thread Header */}
                  <div className="p-4 px-5 border-b border-[#1C1C29] bg-[#0A0A10]/60 flex items-center justify-between shrink-0 select-none">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#8B5CF6] animate-pulse" />
                      <span className="text-xs font-semibold uppercase tracking-wider text-gray-300 font-display">ДИАЛОГ С АССИСТЕНТОМ</span>
                    </div>
                    <div className="text-[9.5px] text-gray-500 font-mono flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-gray-600" />
                      <span className="text-emerald-500 font-semibold uppercase">Sandbox Session Ready</span>
                    </div>
                  </div>

                  {/* MESSAGE ROOM STREAM */}
                  <div className="flex-1 overflow-y-auto p-5 scroll-smooth space-y-5">
                    
                    {messages.map((msg, mIndex) => {
                      const isUser = msg.role === "user";
                      return (
                        <div key={mIndex} className="flex flex-col gap-1.5">
                          {/* Role Header */}
                          <div className={`flex items-center gap-2 px-1 ${isUser ? "justify-end" : "justify-start"} select-none`}>
                            {!isUser && (
                              <div className="w-4.5 h-4.5 rounded bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] text-white flex items-center justify-center font-mono font-bold text-[8.5px] select-none">
                                JV
                              </div>
                            )}
                            <span className="text-[8.5px] font-bold text-gray-500 tracking-wider uppercase font-mono">
                              {isUser ? "ПОЛЬЗОВАТЕЛЬ" : "JARVIS"}
                            </span>
                            {isUser && (
                              <div className="w-4.5 h-4.5 rounded bg-[#1C1C29] border border-[#2D2D3E] text-gray-400 flex items-center justify-center font-mono font-bold text-[8.5px] select-none">
                                US
                              </div>
                            )}
                          </div>
                          
                          {/* Render message segments (Text or tool invocation parameters) */}
                          <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
                            <div className={`max-w-[85%] rounded-2xl p-4 text-xs leading-relaxed select-text ${
                              isUser 
                                ? "bg-[#141423] border border-[#222238] text-gray-200" 
                                : "bg-[#0E0E16] border border-[#161623] text-gray-300 shadow-lg"
                            }`}>
                              {msg.parts.map((part, pIndex) => {
                                // Standard content string
                                if (part.content !== undefined) {
                                  // Let's replace list layouts visually with customized lists
                                  return (
                                    <div key={pIndex} className="markdown-body">
                                      <ReactMarkdown>{part.content}</ReactMarkdown>
                                    </div>
                                  );
                                }
                                
                                // Pending Run Command approval dialog panel
                                if (part.function_call && part.function_call.name === "run_command") {
                                  const call = part.function_call;
                                  const cmdLine = call.args.command;
                                  const reason = call.args.reason || "Системная необходимость для выполнения проекта.";
                                  
                                  const isAnswered = messages.some((m, idx) => {
                                    if (idx <= mIndex) return false;
                                    return m.parts.some(p => p.function_response?.id === call.id);
                                  });

                                  return (
                                    <div key={pIndex} className="bg-red-950/5 border border-red-900/20 rounded-xl p-4 my-3 flex flex-col gap-3 font-sans shrink-0">
                                      <div className="flex items-center gap-2 text-red-400 font-bold text-[10px] uppercase tracking-wider">
                                        <ShieldAlert className="w-4.5 h-4.5 text-red-500" />
                                        <span>ТРЕБУЕТСЯ АВТОРИЗАЦИЯ ВЫПОЛНЕНИЯ БАШ-КОМАНДЫ</span>
                                      </div>
                                      <p className="text-[10px] text-gray-400">
                                        ИИ-ассистент запрашивает системный вызов терминала в песочнице:
                                      </p>
                                      <div className="bg-[#0E0E12] border border-red-900/30 p-3 rounded-lg font-mono text-xs text-red-400 overflow-x-auto select-all select-text leading-normal">
                                        {cmdLine}
                                      </div>
                                      <div className="text-[9.5px] text-gray-500 font-sans italic">
                                        💡 <b>Обоснование:</b> {reason}
                                      </div>
                                     
                                      {!isAnswered ? (
                                        <div className="flex items-center gap-2.5 mt-1">
                                          <button
                                            onClick={() => approveModelCommand(cmdLine, call.id || "", pIndex, mIndex)}
                                            disabled={isLoading}
                                            className="bg-[#3B82F6] hover:bg-blue-600 disabled:opacity-50 text-white font-semibold px-4 py-2 rounded-lg text-[10px] cursor-pointer transition uppercase tracking-wider flex items-center gap-1.5 shadow"
                                          >
                                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                                            <span>Одобрить</span>
                                          </button>
                                          <button
                                            onClick={() => rejectModelCommand(call.id || "")}
                                            disabled={isLoading}
                                            className="border border-[#1C1C29] bg-[#14141F] hover:bg-[#1C1C2E] disabled:opacity-50 text-gray-400 hover:text-white font-semibold px-4 py-2 rounded-lg text-[10px] cursor-pointer transition uppercase tracking-wider flex items-center gap-1.5"
                                          >
                                            <X className="w-3.5 h-3.5" />
                                            <span>Отменить</span>
                                          </button>
                                        </div>
                                      ) : (
                                        <div className="inline-flex items-center gap-1 text-[9px] text-gray-500 uppercase tracking-widest font-bold">
                                          <Check className="w-3.5 h-3.5 text-emerald-500 stroke-[3]" />
                                          <span>Решение согласовано пользователем</span>
                                        </div>
                                      )}
                                    </div>
                                  );
                                }

                                // Beautiful open_browser frame
                                if (part.function_call && part.function_call.name === "open_browser") {
                                  const call = part.function_call;
                                  const targetUrl = call.args.url;
                                  const purpose = call.args.purpose || "Просмотр страницы";
                                  return (
                                    <div key={pIndex} className="my-3 border border-indigo-900/30 bg-[#0E0E16] rounded-xl overflow-hidden font-sans max-w-full">
                                      <div className="bg-[#101017] border-b border-[#1C1C29] px-4 py-2 flex items-center justify-between gap-4 text-xs font-mono">
                                        <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                          <span className="w-2.5 h-2.5 rounded-full bg-red-500/80"></span>
                                          <span className="w-2.5 h-2.5 rounded-full bg-amber-500/80 flex-shrink-0"></span>
                                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80 flex-shrink-0"></span>
                                          <div className="bg-[#07070C] border border-[#1C1C29] rounded-md px-3 py-1 text-[11px] text-[#A3A3A3] flex-1 truncate select-all flex items-center gap-1.5 ml-1.5">
                                            <span className="text-gray-500">🌐</span>
                                            <span className="truncate">{targetUrl}</span>
                                          </div>
                                        </div>
                                        
                                        <a 
                                          href={targetUrl} 
                                          target="_blank" 
                                          rel="noreferrer"
                                          className="bg-[#3B82F6] hover:bg-blue-600 text-white font-semibold px-2.5 py-1 rounded text-[9.5px] transition uppercase tracking-wider flex items-center shrink-0"
                                        >
                                          <span>Открыть вкладку ↗</span>
                                        </a>
                                      </div>
                                      <div className="p-4 text-xs">
                                        <p className="text-[#A3A3A3] mb-1.5 leading-relaxed">
                                          🧭 <b>Запрос на навигацию:</b> {purpose}
                                        </p>
                                        <p className="text-[10px] text-gray-600 font-mono">
                                          Нажмите кнопку выше, если браузер заблокировал автоматическое открытие новой страницы.
                                        </p>
                                      </div>
                                    </div>
                                  );
                                }

                                // General safe tool calls
                                if (part.function_call) {
                                  return (
                                    <div key={pIndex} className="bg-[#12121D] border border-[#23233A] p-2.5 px-3 rounded-xl mt-1.5 flex items-center gap-2 text-[10px] font-mono text-gray-400">
                                      <div className="w-1.5 h-1.5 rounded-full bg-[#3B82F6] animate-pulse"></div>
                                      <span>Инициализация инструмента:</span>
                                      <span className="text-[#3B82F6] font-bold bg-[#1C1C2C] border border-[#2F2F4C] px-1.5 py-0.5 rounded text-[9.5px]">
                                        {part.function_call.name}
                                      </span>
                                    </div>
                                  );
                                }

                                // Safe tool response feedback
                                if (part.function_response) {
                                  return (
                                    <div key={pIndex} className="bg-[#12121D]/40 border border-[#1F1F35] p-2 text-[9px] font-mono text-gray-600 rounded-lg mt-1.5">
                                      [Ответ терминала ({part.function_response.name})]: Успешно синхронизирован с песочницей.
                                    </div>
                                  );
                                }

                                return null;
                              })}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    
                    {/* Typing loader state */}
                    {isLoading && (
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-2 px-1 select-none">
                          <div className="w-5 h-5 rounded bg-[#1C1C2A] border border-[#2D2D3E] flex items-center justify-center">
                            <Loader2 className="w-3 h-3 text-[#3B82F6] animate-spin" />
                          </div>
                          <span className="text-[8.5px] font-bold text-[#3B82F6] tracking-widest uppercase font-mono">
                            ДЖАРВИС ДУМАЕТ...
                          </span>
                        </div>
                        <div className="bg-[#0E0E16] border border-[#161623] rounded-2xl p-4 text-xs max-w-[85%] inline-flex items-center gap-2.5 text-gray-400 font-mono">
                          <Loader2 className="w-3.5 h-3.5 text-[#3B82F6] animate-spin" />
                          <span>Анализирую рабочий каталог, проектирую файловую структуру...</span>
                        </div>
                      </div>
                    )}
                    
                    <div ref={chatEndRef} />
                  </div>

                  {/* CHAT RECONCILED INPUT */}
                  <div className="p-4 border-t border-[#1C1C29] bg-[#0A0A10]/95 shrink-0 relative">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        submitUserChat();
                      }}
                      className="bg-[#0E0E16] border border-[#1C1C29] focus-within:border-[#2C2C42] rounded-2xl p-2.5 flex items-center justify-between gap-3 transition-colors duration-200"
                    >
                      <div className="flex items-center gap-1.5 shrink-0 select-none pl-1">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab("files");
                            setIsCreatingFile(true);
                          }}
                          className="w-8 h-8 rounded-lg border border-[#1C1C29] bg-[#12121F] hover:bg-[#1E1E2F] flex items-center justify-center text-gray-400 hover:text-white text-sm transition"
                          title="Создать новый файл"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <input
                        type="text"
                        value={inputMessage}
                        onChange={(e) => setInputMessage(e.target.value)}
                        disabled={isLoading}
                        placeholder="Добавь файл, найди нужную библиотеку или напиши скрипт..."
                        className="flex-1 bg-transparent border-none py-2 text-xs text-gray-200 placeholder-gray-600 focus:outline-none focus:ring-0 font-sans leading-relaxed"
                      />
                      
                      <div className="flex items-center gap-2.5 select-none shrink-0">
                        <span className="text-[9px] text-gray-600 font-mono font-medium hidden sm:inline">Ctrl + Enter для отправки</span>
                        <button
                          type="submit"
                          disabled={isLoading || !inputMessage.trim()}
                          className="bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:from-[#7C3AED] hover:to-[#2563EB] disabled:from-[#1C1C29] disabled:to-[#1C1C29] disabled:opacity-30 text-white transition-all duration-300 p-2.5 px-5 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-lg"
                        >
                          <span>Спросить</span>
                          <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              </div>

              {/* SIDE PANELS COLUMN (1/3 width, exactly like original right column) */}
              <div className="lg:col-span-1 flex flex-col gap-6 h-full overflow-hidden">
                
                {/* 1. COMPACT ARCHIVE FILES PROJECT LIST */}
                <div 
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`bg-[#0B0B11] border rounded-2xl p-5 flex flex-col h-[48%] overflow-hidden shadow-xl relative transition-all duration-200 ${
                    isDraggingOverFiles 
                      ? "border-[#3B82F6] bg-[#0E121F]" 
                      : "border-[#1C1C29]"
                  }`}
                >
                  {/* Drag and Drop hover overlay */}
                  <AnimatePresence>
                    {isDraggingOverFiles && (
                      <motion.div 
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="absolute inset-0 bg-[#3B82F6]/10 backdrop-blur-xs flex flex-col items-center justify-center gap-2 p-4 text-center z-10 pointer-events-none border border-[#3B82F6] border-dashed rounded-2xl"
                      >
                        <Upload className="w-8 h-8 text-[#3B82F6] animate-bounce" />
                        <span className="text-xs font-bold text-[#3B82F6] uppercase tracking-wider leading-none">Отпустите файлы для загрузки</span>
                        <span className="text-[9px] text-gray-500 font-mono">Они сохранятся в Jarvis Workspace</span>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="flex items-center justify-between mb-4 shrink-0 z-20 select-none">
                    <div className="flex items-center gap-2">
                      <HardDrive className="w-4 h-4 text-gray-400" />
                      <h3 className="text-[11px] font-bold text-gray-300 uppercase tracking-wider font-display">ФАЙЛЫ ПРОЕКТА</h3>
                    </div>
                    
                    <div className="flex items-center gap-1.5 font-mono">
                      <button
                        onClick={() => fileInputRef.current?.click()}
                        className="p-1 px-2 border border-[#1C1C29] bg-[#101017] hover:bg-[#1C1C28] text-[9px] rounded text-white flex items-center gap-1 transition cursor-pointer font-semibold"
                        title="Загрузить локальные файлы с ПК"
                      >
                        <Upload className="w-3 h-3 text-[#3B82F6]" />
                        <span>Импорт</span>
                      </button>
                      
                      <a
                        href="/api/zip_project"
                        download="jarvis_project_workspace.zip"
                        className="p-1 px-2 border border-[#1C1C29] bg-[#101017] hover:bg-[#1C1C28] text-[9px] rounded text-gray-300 flex items-center gap-1 transition cursor-pointer font-semibold"
                        title="Экспортировать весь проект как ZIP"
                      >
                        <Download className="w-3 h-3 text-[#3B82F6]" />
                        <span>Экспорт ZIP</span>
                      </a>

                      <button
                        onClick={refreshFiles}
                        className="p-1 px-1.5 border border-[#1C1C29] bg-[#101017] hover:bg-[#1C1C28] text-gray-400 hover:text-white rounded transition"
                        title="Обновить список"
                      >
                        <RefreshCw className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Hidden Input field for file select trigger */}
                  <input 
                    type="file" 
                    ref={fileInputRef} 
                    className="hidden" 
                    multiple 
                    onChange={(e) => {
                      if (e.target.files) {
                        for (let i = 0; i < e.target.files.length; i++) {
                          handleFileUpload(e.target.files[i]);
                        }
                      }
                    }}
                  />
                  
                  <div className="flex-1 overflow-y-auto space-y-1 pr-1 text-xs select-text">
                    {files.length === 0 ? (
                      <div className="text-[10px] text-gray-600 italic p-4 text-center border border-dashed border-[#1C1C29] rounded-xl bg-[#08080E]/40 mt-1 flex flex-col items-center justify-center gap-2 h-full min-h-[120px]">
                        <Upload className="w-6 h-6 text-gray-700" />
                        <span>Рабочая папка пуста. Перетащите файлы сюда или загрузите с ПК!</span>
                      </div>
                    ) : (
                      files.slice(0, 15).map((file, i) => {
                        const sizeKB = (file.size / 1024).toFixed(1);
                        return (
                           <div
                            key={i}
                            className="flex items-center justify-between p-1.5 hover:bg-[#12121D] rounded-lg border border-transparent hover:border-[#1C1C29] transition group select-none"
                          >
                            <div className="flex items-center gap-2 truncate min-w-0 flex-1 cursor-pointer" onClick={() => openFileContent(file.name)}>
                              <FileCode className="w-3.5 h-3.5 text-gray-500 shrink-0" />
                              <span className="text-gray-300 font-medium truncate font-mono text-[11px] group-hover:text-white transition">
                                {file.name}
                              </span>
                            </div>
                            
                            <div className="flex items-center gap-1 shrink-0 pl-2">
                              <span className="text-[9px] text-gray-500 font-mono mr-1">
                                {sizeKB} KB
                              </span>
                              
                              <button
                                onClick={() => openFileContent(file.name)}
                                className="p-1 px-[5px] border border-[#141420] bg-[#101017] hover:bg-[#1B1B2A] text-[9px] rounded text-gray-300 hover:text-white transition flex items-center gap-0.5 cursor-pointer"
                                title="Просмотреть код"
                              >
                                <Code className="w-2.5 h-2.5" />
                              </button>

                              <a
                                href={`/api/download_file?name=${encodeURIComponent(file.name)}`}
                                download={file.name.split("/").pop()}
                                className="p-1 px-[5px] border border-[#141420] bg-[#101017] hover:bg-[#1B1B2A] text-[9px] rounded text-gray-300 hover:text-white transition flex items-center gap-0.5 cursor-pointer"
                                title="Скачать файл"
                              >
                                <Download className="w-2.5 h-2.5 text-[#3B82F6]" />
                              </a>
                            </div>
                          </div>
                        );
                      })
                    )}
                    {files.length > 15 && (
                      <p className="text-[9px] text-gray-600 font-mono italic text-center py-1 bg-[#09090F]/65 border border-dashed border-[#13131F] rounded mt-1.5 select-none" onClick={() => setActiveTab("files")}>
                        Отображено первые 15 из {files.length} файлов. Посмотреть все файлы ➔
                      </p>
                    )}
                  </div>
                </div>

                {/* 2. COMPACT Sandbox terminal Console Events list */}
                <div className="bg-[#0B0B11] border border-[#1C1C29] rounded-2xl p-5 flex flex-col h-[52%] overflow-hidden shadow-xl">
                  <div className="flex items-center justify-between mb-4 shrink-0 select-none">
                    <div className="flex items-center gap-2">
                      <Terminal className="w-4 h-4 text-gray-400" />
                      <h3 className="text-[11px] font-bold text-gray-300 uppercase tracking-wider font-display">КОНСОЛЬ ПЕСОЧНИЦЫ</h3>
                    </div>
                    <button
                      onClick={() => setLogs([])}
                      className="text-[10px] text-gray-500 hover:text-white transition font-mono hover:underline"
                    >
                      Очистить
                    </button>
                  </div>
                  
                  <div className="flex-1 overflow-y-auto space-y-1 pr-1 font-mono text-[10.5px] select-text">
                    {logs.length === 0 ? (
                      <div className="text-gray-600 italic p-4 text-center">
                        Логи пустые. Выполненные bash-команды выразятся здесь в реальном времени.
                      </div>
                    ) : (
                      logs.slice(-30).map((log) => {
                        let badgeColor = "text-gray-500";
                        if (log.type === "api") badgeColor = "text-[#3B82F6] font-semibold";
                        if (log.type === "cmd") badgeColor = "text-amber-500";
                        if (log.type === "file") badgeColor = "text-white font-medium";
                        if (log.type === "error") badgeColor = "text-red-500 bg-red-950/15 px-1 py-0.5 rounded font-semibold";
                        if (log.type === "success") badgeColor = "text-emerald-500 font-semibold";
                        
                        const urlRegex = /(https?:\/\/[^\s]+)/g;
                        const parts = log.message.split(urlRegex);
                        
                        return (
                          <div key={log.id} className="flex items-start gap-2.5 px-3 py-1.5 border-b border-[#141421] leading-normal font-mono text-[10.5px]">
                            <span className="text-gray-600 text-[9px] font-sans mt-0.5 shrink-0">[{log.timestamp}]</span>
                            <span className={`${badgeColor} break-all flex-1`}>
                              {parts.map((part, index) => {
                                if (part.match(urlRegex)) {
                                  return (
                                    <a 
                                      key={index} 
                                      href={part} 
                                      target="_blank" 
                                      rel="noreferrer" 
                                      className="text-blue-400 hover:text-blue-300 underline font-semibold cursor-pointer"
                                    >
                                      {part}
                                    </a>
                                  );
                                }
                                return part;
                              })}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                  
                  {/* QUICK MANUAL COMMAND SCRIPT FORM */}
                  <div className="mt-4 border-t border-[#1C1C29] pt-4 shrink-0 select-none">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={customTerminalCommand}
                        onChange={(e) => setCustomTerminalCommand(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") executeTerminal();
                        }}
                        disabled={terminalIsRunning}
                        placeholder="Быстрый bash (например: npm run lint)"
                        className="flex-1 bg-[#08080E] border border-[#1C1C29] focus:border-[#2D2D40] rounded-xl px-4 py-2 text-[10.5px] font-mono text-gray-200 placeholder-gray-650 focus:outline-none transition"
                      />
                      <button
                        onClick={() => executeTerminal()}
                        disabled={terminalIsRunning || !customTerminalCommand.trim()}
                        className="bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:from-[#7C3AED] hover:to-[#2563EB] disabled:from-[#1C1C29] disabled:to-[#1C1C29] disabled:opacity-30 border-none p-2.5 rounded-xl text-white transition-all cursor-pointer shadow-md select-none flex items-center justify-center shrink-0"
                        title="Выполнить в терминале"
                      >
                        {terminalIsRunning ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

              </div>
            </div>
          )}

          {/* TAB CONTENT: 2. ADVANCED FILES COMMANDER IN-DEPTH VIEW */}
          {activeTab === "files" && (
            <div className="flex-1 p-6 overflow-y-auto flex flex-col gap-6">
              
              <div className="bg-[#0B0B11] border border-[#1C1C29] rounded-2xl p-6 shadow-2xl">
                
                {/* Advanced header */}
                <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 border-b border-[#1C1C29] pb-5 select-none">
                  <div>
                    <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider flex items-center gap-2">
                      <FolderOpen className="w-5 h-5 text-[#8B5CF6]" />
                      <span>Полный файловый менеджер проекта</span>
                    </h3>
                    <p className="text-[10px] text-gray-500 font-mono mt-0.5">
                      Просмотр, создание, скачивание и удаление файлов во всем рабочем окружении sandbox
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5 flex-wrap">
                    {/* Inline file creator input trigger toggle */}
                    {!isCreatingFile ? (
                      <button
                        onClick={() => setIsCreatingFile(true)}
                        className="bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:from-[#7C3AED] hover:to-[#2563EB] text-white font-semibold px-4.5 py-2 rounded-xl text-xs flex items-center gap-1.5 transition cursor-pointer shadow"
                      >
                        <Plus className="w-4 h-4 text-white stroke-[2.5]" />
                        <span>Новый Файл</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-2 bg-[#0E0E16] border border-[#1C1C29] p-1.5 rounded-xl">
                        <input
                          type="text"
                          placeholder="filename.tsx"
                          value={newFileName}
                          onChange={(e) => setNewFileName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") createEmptyFile();
                          }}
                          className="bg-transparent border-none text-xs text-white px-2.5 py-1 focus:outline-none min-w-[150px] font-mono placeholder-gray-650"
                        />
                        <button
                          onClick={() => createEmptyFile()}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold p-1 px-3.5 rounded-lg text-[10px] uppercase transition cursor-pointer"
                        >
                          Создать
                        </button>
                        <button
                          onClick={() => {
                            setIsCreatingFile(false);
                            setNewFileName("");
                          }}
                          className="p-1 text-gray-500 hover:text-white"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    <input
                      type="text"
                      placeholder="Быстрый поиск файлов..."
                      value={fileSearchQuery}
                      onChange={(e) => setFileSearchQuery(e.target.value)}
                      className="bg-[#0E0E16] border border-[#1C1C29] rounded-xl px-4 py-2 text-xs text-gray-200 placeholder-gray-650 focus:outline-none min-w-[180px]"
                    />
                  </div>
                </div>

                {/* Big detailed files list representation */}
                <div className="mt-6">
                  {files.filter(f => f.name.toLowerCase().includes(fileSearchQuery.toLowerCase())).length === 0 ? (
                    <div className="text-center py-12 border border-dashed border-[#1C1C29] bg-[#08080E]/40 rounded-xl flex flex-col items-center justify-center gap-3">
                      <FileText className="w-10 h-10 text-gray-700 animate-pulse" />
                      <p className="text-xs text-gray-500 italic">Файлы не обнаружены по текущему условию поиска.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {files.filter(f => f.name.toLowerCase().includes(fileSearchQuery.toLowerCase())).map((file, i) => {
                        const sizeKB = (file.size / 1024).toFixed(1);
                        const isMainOrServerRoute = file.name === "server.ts" || file.name === "src/App.tsx" || file.name === "package.json";
                        
                        return (
                          <div 
                            key={i} 
                            className="bg-[#0D0D15]/80 border border-[#161623] hover:border-[#1E1E30] rounded-xl p-4 flex flex-col justify-between gap-4 hover:shadow-lg transition duration-200"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="p-2 bg-[#12121E] border border-[#1F1F35] rounded-xl shrink-0 select-none">
                                <FileCode className="w-5 h-5 text-gray-400" />
                              </div>
                              <div className="truncate min-w-0">
                                <h4 className="text-xs font-bold text-gray-200 font-mono truncate select-all">{file.name}</h4>
                                <span className="text-[10px] text-gray-500 font-mono mt-0.5 block select-none">Размер: {sizeKB} KB</span>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-3 border-t border-[#141421] pt-3 shrink-0 select-none">
                              <div className="flex items-center gap-1.5">
                                <button
                                  onClick={() => openFileContent(file.name)}
                                  className="p-2 px-3 border border-[#1C1C29] bg-[#101017] hover:bg-[#1C1C2E] text-[10px] font-semibold text-gray-300 hover:text-white rounded-lg transition cursor-pointer flex items-center gap-1"
                                >
                                  <Code className="w-3 h-3 text-[#3B82F6]" />
                                  <span>Правка</span>
                                </button>
                                
                                <a
                                  href={`/api/download_file?name=${encodeURIComponent(file.name)}`}
                                  download={file.name.split("/").pop()}
                                  className="p-2 border border-[#1C1C29] bg-[#101017] hover:bg-[#1C1C2E] text-[10px] text-gray-450 hover:text-white rounded-lg transition flex items-center justify-center shrink-0 cursor-pointer"
                                  title="Скачать файл"
                                >
                                  <Download className="w-3.5 h-3.5 text-[#3B82F6]" />
                                </a>
                              </div>

                              {!isMainOrServerRoute ? (
                                <button
                                  onClick={() => deleteWorkspaceFile(file.name)}
                                  className="p-2 text-gray-500 hover:text-red-400 hover:bg-red-950/25 rounded-lg border border-transparent hover:border-red-900/30 transition shrink-0 cursor-pointer"
                                  title="Удалить файл из проекта"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              ) : (
                                <span className="text-[9px] text-gray-600 font-mono italic uppercase tracking-wider select-none px-2 bg-[#141421] border border-[#1C1C2C] rounded-md">Система</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

              </div>

            </div>
          )}

          {/* TAB CONTENT: 3. IMMERSIVE SANDBOX TERMINAL AND OPERATIONS COCKPIT */}
          {activeTab === "console" && (
            <div className="flex-1 p-6 overflow-y-auto flex flex-col gap-6">
              
              <div className="bg-[#0B0B11] border border-[#1C1C29] rounded-2xl p-6 shadow-2xl flex flex-col gap-5 min-h-[500px]">
                
                {/* Advanced metrics & buttons */}
                <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 border-b border-[#1C1C29] pb-5 select-none">
                  <div>
                    <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider flex items-center gap-2">
                      <Terminal className="w-5 h-5 text-amber-500" />
                      <span>Аппаратный терминал песочницы sandbox</span>
                    </h3>
                    <p className="text-[10px] text-gray-500 font-mono mt-0.5">
                      Направленный запуск тестирования, сборки, скриптов компиляции и аналитики в защищенной среде.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 select-mono">
                    <button
                      onClick={() => setLogs([])}
                      className="p-2 px-4-5 text-xs font-semibold text-gray-400 hover:text-white border border-[#1C1C29] bg-[#101017] hover:bg-[#1C1C2E] hover:underline rounded-lg transition cursor-pointer"
                    >
                      Очистить лог-таблицу
                    </button>
                  </div>
                </div>

                {/* Instant action triggers */}
                <div className="flex flex-wrap items-center gap-3 select-none">
                  <span className="text-[10px] font-mono font-bold text-gray-500 uppercase tracking-widest mr-1">Быстрые Скрипты:</span>
                  
                  <button
                    onClick={() => executeTerminal("npm run lint")}
                    disabled={terminalIsRunning}
                    className="p-2 px-3 border border-amber-900/30 bg-[#1D160E] hover:bg-amber-900/20 text-[10.5px] font-mono text-amber-400 rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                    <span>Linter (npm run lint)</span>
                  </button>

                  <button
                    onClick={() => executeTerminal("npm run build")}
                    disabled={terminalIsRunning}
                    className="p-2 px-3 border border-indigo-900/30 bg-[#150E28] hover:bg-indigo-900/20 text-[10.5px] font-mono text-purple-400 rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow"
                  >
                    <Plus className="w-3.5 h-3.5 text-purple-500" />
                    <span>Build Compile (npm run build)</span>
                  </button>

                  <button
                    onClick={() => executeTerminal("ls -la")}
                    disabled={terminalIsRunning}
                    className="p-2 px-3 border border-indigo-900/30 bg-[#10101B] hover:bg-[#19192C] text-[10.5px] font-mono text-blue-400 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <HardDrive className="w-3.5 h-3.5 text-blue-500" />
                    <span>Каталог (ls -la)</span>
                  </button>
                </div>

                {/* Extended logs screen */}
                <div className="flex-1 bg-[#06060A] border border-[#141421] rounded-2xl p-4.5 font-mono text-xs overflow-y-auto min-h-[300px] shadow-inner select-text">
                  {logs.length === 0 ? (
                    <div className="text-gray-650 italic py-16 text-center">
                      Системные логи отсутствуют. Пожалуйста, запустите быструю команду выше для заполнения консоли.
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {logs.map((log) => {
                        let badgeColor = "text-gray-500";
                        if (log.type === "api") badgeColor = "text-[#3B82F6]";
                        if (log.type === "cmd") badgeColor = "text-amber-500";
                        if (log.type === "file") badgeColor = "text-white";
                        if (log.type === "error") badgeColor = "text-red-500 bg-red-950/20 px-1 py-0.5 rounded";
                        if (log.type === "success") badgeColor = "text-emerald-500";
                        
                        return (
                          <div key={log.id} className="flex items-center gap-3.5 py-1 border-b border-[#0E0E14] leading-relaxed">
                            <span className="text-gray-600 text-[10px] shrink-0 font-sans">[{log.timestamp}]</span>
                            <span className="text-gray-500 text-[9px] uppercase tracking-wider font-bold bg-[#141421] border border-[#1C1C30] px-1 rounded scale-90 shrink-0">{log.type}</span>
                            <span className={`${badgeColor} break-all flex-1`}>{log.message}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Big full screen bash terminal trigger bar */}
                <div className="mt-2 text-sans select-none">
                  <span className="block text-[10px] text-gray-500 font-mono font-bold uppercase tracking-wider mb-2">Направленная bash-команда / команда терминала:</span>
                  <div className="flex items-center gap-3">
                    <input
                      type="text"
                      value={customTerminalCommand}
                      onChange={(e) => setCustomTerminalCommand(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") executeTerminal();
                      }}
                      disabled={terminalIsRunning}
                      placeholder="Введите любую bash команду, например: npm i lodash или npx tsc"
                      className="flex-1 bg-[#06060A] border border-[#1C1C29] focus:outline-none focus:border-[#2E2E40] rounded-xl px-4.5 py-3 text-xs font-mono text-gray-200 placeholder-gray-600 tracking-wide transition"
                    />
                    <button
                      onClick={() => executeTerminal()}
                      disabled={terminalIsRunning || !customTerminalCommand.trim()}
                      className="bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:from-[#7C3AED] hover:to-[#2563EB] disabled:from-[#1C1C29] disabled:to-[#1C1C29] disabled:opacity-30 border-none p-3.5 px-6 rounded-xl text-white font-bold text-xs transition-all cursor-pointer shadow-md flex items-center gap-2"
                    >
                      {terminalIsRunning ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-white" />
                          <span>Запуск...</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4 fill-current stroke-[1.5]" />
                          <span>Выполнить</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

              </div>

            </div>
          )}

          {/* TAB CONTENT: 4. DIRECT AI PROVIDER / SECURITY SETTINGS PANEL */}
          {activeTab === "settings" && (
            <div className="flex-1 p-6 overflow-y-auto flex flex-col gap-6 select-text">
              
              <div className="bg-[#0B0B11] border border-[#1C1C29] rounded-2xl p-6 shadow-2xl max-w-2xl mx-auto w-full">
                
                <div className="flex items-center gap-3.5 border-b border-[#1C1C29] pb-5 shrink-0 select-none">
                  <div className="w-11 h-11 rounded-xl bg-[#231A3C] border border-[#302157] flex items-center justify-center text-xl">
                    ⚙️
                  </div>
                  <div>
                    <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider">Параметры ИИ-окружения Jarvis</h3>
                    <p className="text-[10px] text-gray-500 font-mono mt-0.5">Тонкая настройка API токенов и активных лингвистических ядер</p>
                  </div>
                </div>

                <div className="space-y-6 mt-6">
                  {/* SELECT AI PROVIDER */}
                  <div>
                    <label className="block text-gray-400 font-bold mb-1.5 uppercase font-mono text-[9.5px] select-none">Активный ИИ Модель-Провайдер:</label>
                    <select
                      value={currentProviderChoice}
                      onChange={(e) => {
                        const value = e.target.value as any;
                        setCurrentProviderChoice(value);
                        const defaultModel = PROVIDER_MODELS[value][0].id;
                        setCurrentModelChoice(defaultModel);
                      }}
                      className="w-full bg-[#08080E] border border-[#1C1C29] rounded-xl px-4 py-3 text-xs text-gray-200 focus:outline-none focus:border-[#2C2C40] transition"
                    >
                      <option value="gemini">Google Gemini SDK (Встроенный по умолчанию)</option>
                      <option value="openai">OpenAI ChatGPT API (Proxy-вызовы)</option>
                      <option value="deepseek">DeepSeek AI API (Proxy-вызовы)</option>
                    </select>
                  </div>

                  {/* SELECT MODEL CHASSIS */}
                  <div>
                    <label className="block text-gray-400 font-bold mb-1.5 uppercase font-mono text-[9.5px] select-none">Нейросетевое языковое ядро:</label>
                    <select
                      value={currentModelChoice}
                      onChange={(e) => setCurrentModelChoice(e.target.value)}
                      className="w-full bg-[#08080E] border border-[#1C1C29] rounded-xl px-4 py-3 text-xs text-gray-200 focus:outline-none focus:border-[#2C2C40] transition"
                    >
                      {PROVIDER_MODELS[currentProviderChoice].map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* MANAGE ENCRYPTED TOKEN SECTOR */}
                  <div className="border-t border-[#161623] pt-5">
                    <h4 className="text-[10.5px] font-bold text-[#8B5CF6] uppercase tracking-widest font-mono mb-4 flex items-center gap-1.5 select-none">
                      <Lock className="w-4 h-4 text-[#8B5CF6]" />
                      <span>Локальный зашифрованный сейф API-токенов:</span>
                    </h4>
                    
                    <div className="space-y-4 font-mono text-xs">
                      <div>
                        <div className="flex items-center justify-between mb-1.5 font-sans select-none">
                          <label className="text-gray-400 font-bold text-[9.5px]">Ключ Google Gemini API:</label>
                          <a href="https://aistudio.google.com/" target="_blank" rel="noreferrer" className="text-[9.5px] text-blue-400 hover:underline">Получить в AI Studio ↗</a>
                        </div>
                        <input
                          type="password"
                          placeholder={status.gemini_api_key_configured ? "•••••••••••••••••••••••••••••••• (Ключ сохранен в сессии)" : "Вставьте AIzaSy... для переопределения встроенного лимита"}
                          value={geminiKeyInput}
                          onChange={(e) => setGeminiKeyInput(e.target.value)}
                          className="w-full bg-[#08080E] border border-[#1C1C29] rounded-xl px-4 py-2.5 text-xs focus:outline-none focus:border-[#2C2C40] text-gray-300 transition"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5 font-sans select-none">
                          <label className="text-gray-400 font-bold text-[9.5px]">Жетон OpenAI (ChatGPT):</label>
                          <a href="https://platform.openai.com/" target="_blank" rel="noreferrer" className="text-[9.5px] text-blue-400 hover:underline">Настройки OpenAI ↗</a>
                        </div>
                        <input
                          type="password"
                          placeholder={status.openai_api_key_configured ? "••••••••••••••••••••••••••••••••" : "sk-proj-..."}
                          value={openaiKeyInput}
                          onChange={(e) => setOpenaiKeyInput(e.target.value)}
                          className="w-full bg-[#08080E] border border-[#1C1C29] rounded-xl px-4 py-2.5 text-xs focus:outline-none focus:border-[#2C2C40] text-gray-300 transition"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5 font-sans select-none">
                          <label className="text-gray-400 font-bold text-[9.5px]">Жетон DeepSeek Token:</label>
                          <a href="https://platform.deepseek.com/" target="_blank" rel="noreferrer" className="text-[9.5px] text-blue-400 hover:underline">Кабинет DeepSeek ↗</a>
                        </div>
                        <input
                          type="password"
                          placeholder={status.deepseek_api_key_configured ? "••••••••••••••••••••••••••••••••" : "sk-..."}
                          value={deepseekKeyInput}
                          onChange={(e) => setDeepseekKeyInput(e.target.value)}
                          className="w-full bg-[#08080E] border border-[#1C1C29] rounded-xl px-4 py-2.5 text-xs focus:outline-none focus:border-[#2C2C40] text-gray-300 transition"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-[#161623] pt-5 select-none flex flex-col gap-2.5">
                    <button
                      onClick={handleSaveSettings}
                      className="w-full bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:from-[#7C3AED] hover:to-[#2563EB] text-white font-semibold py-3.5 rounded-xl text-xs transition uppercase tracking-widest cursor-pointer shadow-lg"
                    >
                      Сохранить и применить параметры
                    </button>
                    <p className="text-[9px] text-[#737373] text-center font-mono leading-normal select-none">
                      Все ключи хранятся внутри изолированного защищенного контейнера песочницы и шифруются во время выполнения сеанса.
                    </p>
                  </div>
                </div>

              </div>

            </div>
          )}

        </main>

        {/* METRICS DISCLOSURE FOOTER */}
        <footer className="h-10 shrink-0 border-t border-[#1C1C29] bg-[#0A0A10] px-6 flex items-center justify-between text-[9.5px] text-gray-500 font-mono select-none z-10">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              CONTAINER STATUS: ACTIVE
            </span>
            <span className="text-gray-800">|</span>
            <span>PORT EXPOSURE ROUTE: <a href="http://localhost:3000" target="_blank" rel="noreferrer" className="hover:text-white transition">3000</a></span>
          </div>
          <div className="hidden sm:block text-center font-bold tracking-[0.4em] text-gray-700 select-none uppercase">R E C O R E . I O</div>
          <div>
            <span>SYSTEM WORKSPACE NODE: /workspace</span>
          </div>
        </footer>

      </div>

      {/* EDIT OVERLAY PANEL MODAL CONTAINER */}
      <AnimatePresence>
        {activeEditingFile && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/90 flex items-center justify-center p-4 sm:p-6 z-50 backdrop-blur-sm"
          >
            <motion.div 
              initial={{ scale: 0.96, y: 15 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, y: 15 }}
              className="bg-[#121212] border border-[#262626] rounded max-w-4xl w-full h-[80vh] flex flex-col overflow-hidden shadow-2xl"
            >
              {/* Overlay header */}
              <div className="px-5 py-4 border-b border-[#262626] bg-[#0D0D0D] flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="p-1.5 bg-[#171717] border border-[#262626] rounded">
                    <FileCode className="w-4 h-4 text-[#3B82F6]" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-white font-mono uppercase tracking-wide">
                      {activeEditingFile}
                    </h4>
                    <p className="text-[9px] text-[#A3A3A3] font-mono">
                      Встроенный редактор кода песочницы
                    </p>
                  </div>
                </div>
                
                <div className="flex items-center gap-2">
                  <button
                    onClick={saveFileContent}
                    className="p-1.5 px-3.5 bg-[#3B82F6] hover:bg-blue-600 text-white font-semibold text-[10px] rounded transition uppercase tracking-wider flex items-center gap-1 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Сохранить</span>
                  </button>
                  <button
                    onClick={() => setActiveEditingFile(null)}
                    className="p-1.5 bg-[#171717] border border-[#262626] hover:bg-[#262626] rounded text-[#A3A3A3] hover:text-white transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Textarea Code block editor */}
              <div className="flex-1 p-5 overflow-hidden">
                <textarea
                  value={editorValue}
                  onChange={(e) => setEditorValue(e.target.value)}
                  className="w-full h-full bg-[#0A0A0A] border border-[#262626] p-4 rounded font-mono text-[11.5px] text-white focus:outline-none focus:border-[#404040] leading-relaxed resize-none select-text"
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* SETTINGS OVERLAY POPUP */}
      <AnimatePresence>
        {isSettingsOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/95 flex items-center justify-center p-4 z-50 backdrop-blur-md"
          >
            <motion.div
              initial={{ scale: 0.95, y: 10 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 10 }}
              className="bg-[#121212] border border-[#262626] rounded-xl max-w-lg w-full p-6 flex flex-col shadow-2xl relative"
            >
              <button
                onClick={() => setIsSettingsOpen(false)}
                className="absolute top-4 right-4 text-[#737373] hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              
              <div className="flex items-center gap-3 mb-5 shrink-0">
                <div className="w-10 h-10 rounded bg-[#262626] flex items-center justify-center text-white text-lg font-bold">
                  ⚙️
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider font-display">Настройка ИИ Провайдеров</h4>
                  <p className="text-[9px] text-[#A3A3A3] font-mono">Конфигурация API ключей и ядер песочницы</p>
                </div>
              </div>

              <div className="space-y-4 text-xs">
                {/* SELECT PROVIDER */}
                <div>
                  <label className="block text-[#A3A3A3] font-bold mb-1.5 uppercase font-mono text-[10px]">Активное ядро ИИ:</label>
                  <select
                    value={currentProviderChoice}
                    onChange={(e) => {
                      const value = e.target.value as any;
                      setCurrentProviderChoice(value);
                      const defaultModel = PROVIDER_MODELS[value][0].id;
                      setCurrentModelChoice(defaultModel);
                    }}
                    className="w-full bg-[#0A0A0A] border border-[#262626] rounded px-4 py-2.5 text-xs text-[#E5E5E5] focus:outline-none focus:border-[#404040]"
                  >
                    <option value="gemini">Google Gemini (Встроенный SDK)</option>
                    <option value="openai">OpenAI ChatGPT (Proxy-вызов)</option>
                    <option value="deepseek">DeepSeek AI (Proxy-вызов)</option>
                  </select>
                </div>

                {/* SELECT MODEL */}
                <div>
                  <label className="block text-[#A3A3A3] font-bold mb-1.5 uppercase font-mono text-[10px]">Нейросетевая модель:</label>
                  <select
                    value={currentModelChoice}
                    onChange={(e) => setCurrentModelChoice(e.target.value)}
                    className="w-full bg-[#0A0A0A] border border-[#262626] rounded px-4 py-2.5 text-xs text-[#E5E5E5] focus:outline-none focus:border-[#404040]"
                  >
                    {PROVIDER_MODELS[currentProviderChoice].map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* API KEYS INPUT FORM */}
                <div className="border-t border-[#262626] pt-3.5 mt-2">
                  <h5 className="text-[10px] font-bold text-[#3B82F6] uppercase tracking-widest font-mono mb-3.5 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Локальный сейф ключей API:</span>
                  </h5>
                  
                  <div className="space-y-3 font-mono text-[10.5px]">
                    <div>
                      <div className="flex items-center justify-between mb-1.5 font-sans">
                        <label className="text-[#A3A3A3] font-bold text-[10px]">Ключ Google Gemini:</label>
                        <a href="https://aistudio.google.com/" target="_blank" rel="noreferrer" className="text-[9.5px] text-blue-400 hover:underline">AI Studio ↗</a>
                      </div>
                      <input
                        type="password"
                        placeholder={status.gemini_api_key_configured ? "••••••••••••••••••••••••••••••••" : "AIzaSy... (Укажите, если хотите переопределить переменные)"}
                        value={geminiKeyInput}
                        onChange={(e) => setGeminiKeyInput(e.target.value)}
                        className="w-full bg-[#0A0A0A] border border-[#262626] rounded px-4 py-2 text-xs focus:outline-none focus:border-[#404040] text-slate-200"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5 font-sans">
                        <label className="text-[#A3A3A3] font-bold text-[10px]">Ключ OpenAI Token:</label>
                        <a href="https://platform.openai.com/" target="_blank" rel="noreferrer" className="text-[9.5px] text-blue-400 hover:underline">OpenAI ↗</a>
                      </div>
                      <input
                        type="password"
                        placeholder={status.openai_api_key_configured ? "••••••••••••••••••••••••••••••••" : "sk-proj-..."}
                        value={openaiKeyInput}
                        onChange={(e) => setOpenaiKeyInput(e.target.value)}
                        className="w-full bg-[#0A0A0A] border border-[#262626] rounded px-4 py-2 text-xs focus:outline-none focus:border-[#404040] text-slate-200"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5 font-sans">
                        <label className="text-[#A3A3A3] font-bold text-[10px]">Ключ DeepSeek Token:</label>
                        <a href="https://platform.deepseek.com/" target="_blank" rel="noreferrer" className="text-[9.5px] text-blue-400 hover:underline">DeepSeek ↗</a>
                      </div>
                      <input
                        type="password"
                        placeholder={status.deepseek_api_key_configured ? "••••••••••••••••••••••••••••••••" : "sk-..."}
                        value={deepseekKeyInput}
                        onChange={(e) => setDeepseekKeyInput(e.target.value)}
                        className="w-full bg-[#0A0A0A] border border-[#262626] rounded px-4 py-2 text-xs focus:outline-none focus:border-[#404040] text-slate-200"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2 mt-6">
                <button
                  onClick={handleSaveSettings}
                  className="w-full bg-[#3B82F6] hover:bg-blue-600 text-white font-semibold py-3 rounded text-xs transition uppercase tracking-widest cursor-pointer"
                >
                  Применить параметры окружения
                </button>
                <p className="text-[9px] text-[#737373] text-center font-mono select-none">
                  Ключи шифруются и сохраняются исключительно внутри твоей изолированной сессии.
                </p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
