export interface FileEntry {
  name: string;
  size: number;
  language?: string;
}

export interface ConsoleEvent {
  id: string;
  timestamp: string;
  type: 'api' | 'cmd' | 'file' | 'error' | 'success';
  message: string;
}

export interface Part {
  content?: string;
  function_call?: {
    name: string;
    args: any;
    id?: string;
  };
  function_response?: {
    name: string;
    response: any;
    id?: string;
  };
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'model';
  parts: Part[];
}

export interface PendingCommand {
  name: string;
  args: {
    command: string;
    reason?: string;
  };
  id: string;
}

export interface WorkspaceStatus {
  active_provider: 'gemini' | 'openai' | 'deepseek';
  active_model: string;
  gemini_api_key_configured: boolean;
  openai_api_key_configured: boolean;
  deepseek_api_key_configured: boolean;
  has_env_key: boolean;
}
