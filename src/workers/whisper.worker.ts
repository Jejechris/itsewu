import {
  env,
  pipeline,
  type AutomaticSpeechRecognitionPipeline,
} from "@huggingface/transformers";

env.allowLocalModels = false;

const MODEL_ID = "Xenova/whisper-base";

let transcriberPromise: Promise<AutomaticSpeechRecognitionPipeline> | null = null;

interface ProgressPayload {
  status?: string;
  file?: string;
  progress?: number;
}

async function getTranscriber(): Promise<AutomaticSpeechRecognitionPipeline> {
  if (!transcriberPromise) {
    transcriberPromise = pipeline("automatic-speech-recognition", MODEL_ID, {
      dtype: "q8",
      device: "wasm",
      progress_callback: (info: ProgressPayload) => {
        self.postMessage({
          type: "progress",
          status: info.status ?? "",
          file: info.file ?? "",
          progress: typeof info.progress === "number" ? info.progress : null,
        });
      },
    }).catch((err) => {
      transcriberPromise = null;
      throw err;
    });
  }
  return transcriberPromise;
}

self.addEventListener("message", async (event: MessageEvent) => {
  const data = event.data as
    | { type: "load" }
    | { type: "transcribe"; audio: Float32Array };

  if (data.type === "load") {
    try {
      await getTranscriber();
      self.postMessage({ type: "ready" });
    } catch (err) {
      self.postMessage({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "Gagal memuat model pengenalan suara lokal.",
      });
    }
    return;
  }

  if (data.type === "transcribe") {
    try {
      const transcriber = await getTranscriber();
      const output = await transcriber(data.audio, {
        language: "indonesian",
        task: "transcribe",
        chunk_length_s: 30,
        stride_length_s: 5,
      });
      const text = Array.isArray(output)
        ? output.map((item) => item.text).join(" ")
        : output.text;
      self.postMessage({ type: "result", text: text.trim() });
    } catch (err) {
      self.postMessage({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "Gagal memproses transkripsi suara lokal.",
      });
    }
  }
});
