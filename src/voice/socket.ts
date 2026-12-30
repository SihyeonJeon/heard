export function stream(token: string, names: string[], hear: (text: string) => void) {
  const params = new URLSearchParams({
    sample_rate: "16000",
    encoding: "pcm_s16le",
    speech_model: "assemblyai-stt-3-7-realtime-agent",
    token,
    keyterms_prompt: JSON.stringify(
      [...new Set(["Heard", ...names])].map((term) => term.slice(0, 50)).slice(0, 100),
    ),
  });
  const socket = new WebSocket("wss://streaming.assemblyai.com/v3/ws?" + params);
  const ready = new Promise<void>((resolve, reject) => {
    socket.onopen = () => resolve();
    socket.onerror = () => reject(Error("Connection failed"));
    socket.onclose = () => reject(Error("Closed"));
  });
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.type === "Turn" && message.end_of_turn === true) {
      hear(message.transcript);
    }
    if (message.type === "Termination") {
      socket.close();
    }
  };
  return {
    ready,
    send(frame: Int16Array) {
      if (socket.readyState === 1 && frame.length === 800) {
        socket.send(frame.slice());
      }
    },
    stop() {
      if (socket.readyState === 1) {
        socket.send(JSON.stringify({ type: "Terminate" }));
      } else {
        socket.close();
      }
    },
  };
}
