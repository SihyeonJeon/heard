export function stream(
  token: string,
  names: string[],
  hear: (text: string) => void,
) {
  const q = new URLSearchParams({
    sample_rate: "16000",
    encoding: "pcm_s16le",
    speech_model: "assemblyai-stt-3-7-realtime-agent",
    token,
    keyterms_prompt: JSON.stringify(
      [...new Set(["Heard", ...names])]
        .map((s) => s.slice(0, 50))
        .slice(0, 100),
    ),
  });
  const ws = new WebSocket("wss://streaming.assemblyai.com/v3/ws?" + q);
  const ready = new Promise<void>((resolve, reject) => {
    ws.onopen = () => resolve();
    ws.onerror = () => reject(Error("Connection failed"));
    ws.onclose = () => reject(Error("Closed"));
  });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.type === "Turn" && m.end_of_turn === true) hear(m.transcript);
    if (m.type === "Termination") ws.close();
  };
  return {
    ready,
    send(frame: Int16Array) {
      if (ws.readyState === 1 && frame.length === 800) ws.send(frame.slice());
    },
    stop() {
      if (ws.readyState === 1) ws.send(JSON.stringify({ type: "Terminate" }));
      else ws.close();
    },
  };
}
