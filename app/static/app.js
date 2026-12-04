const serviceStatus = document.querySelector("#service-status");
const imageFile = document.querySelector("#image-file");
const sampleSelect = document.querySelector("#sample-select");
const preview = document.querySelector("#image-preview");
const previewEmpty = document.querySelector("#preview-empty");
const previewCaption = document.querySelector("#preview-caption");
const predictButton = document.querySelector("#predict-button");
const errorMessage = document.querySelector("#error-message");
const resultCard = document.querySelector("#result-card");
const verdict = document.querySelector("#verdict");
const score = document.querySelector("#score");
const scoreBar = document.querySelector("#score-bar");
const thresholdNote = document.querySelector("#threshold-note");
const revealAnswerButton = document.querySelector("#reveal-answer");
const answerMessage = document.querySelector("#answer-message");
const reportSection = document.querySelector("#report-section");
const productNameInput = document.querySelector("#product-name");
const memoInput = document.querySelector("#inspection-memo");
const geminiKeyInput = document.querySelector("#gemini-key");
const clearKeyButton = document.querySelector("#clear-key");
const externalConsent = document.querySelector("#external-consent");
const practiceDraftButton = document.querySelector("#practice-draft");
const geminiDraftButton = document.querySelector("#gemini-draft");
const reportStatus = document.querySelector("#report-status");
const draftEditor = document.querySelector("#draft-editor");
const draftSourceLabel = document.querySelector("#draft-source");
const draftText = document.querySelector("#draft-text");
const reviewConfirmation = document.querySelector("#review-confirmation");
const downloadWordButton = document.querySelector("#download-word");
const video = document.querySelector("#camera-video");
const openCameraButton = document.querySelector("#open-camera");
const closeCameraButton = document.querySelector("#close-camera");
const captureButton = document.querySelector("#capture-photo");

let activeStream = null;
let selectedUpload = null;
let previewObjectUrl = null;
let activeSampleId = null;
let currentResult = null;
let currentDraftSource = null;

function showError(message) {
  errorMessage.textContent = message;
}

function clearResult() {
  resultCard.hidden = true;
  resultCard.classList.remove("defect");
  revealAnswerButton.hidden = true;
  answerMessage.textContent = "";
  currentResult = null;
  currentDraftSource = null;
  reportSection.hidden = true;
  draftEditor.hidden = true;
  draftText.value = "";
  reviewConfirmation.checked = false;
  downloadWordButton.disabled = true;
  externalConsent.checked = false;
  reportStatus.textContent = "";
  reportStatus.classList.remove("error");
}

function setPreview(source, caption, objectUrl = false) {
  if (previewObjectUrl) {
    URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = null;
  }
  if (objectUrl) previewObjectUrl = source;
  preview.src = source;
  preview.hidden = false;
  previewEmpty.hidden = true;
  previewCaption.textContent = caption;
  clearResult();
  showError("");
}

function stopCamera() {
  if (activeStream) {
    for (const track of activeStream.getTracks()) track.stop();
    activeStream = null;
  }
  video.pause();
  video.srcObject = null;
  video.hidden = true;
  closeCameraButton.disabled = true;
  captureButton.hidden = true;
  openCameraButton.disabled = false;
}

function setUpload(blob, filename, caption) {
  selectedUpload = { blob, filename };
  activeSampleId = null;
  sampleSelect.value = "";
  const url = URL.createObjectURL(blob);
  setPreview(url, caption, true);
  predictButton.disabled = false;
}

async function loadSamples() {
  try {
    const response = await fetch("/api/samples");
    if (!response.ok) throw new Error("예제 목록을 불러오지 못했습니다.");
    const samples = await response.json();
    sampleSelect.replaceChildren(new Option("예제 선택…", ""));
    for (const sample of samples) {
      sampleSelect.add(new Option(sample.title, sample.id));
    }
  } catch (error) {
    sampleSelect.replaceChildren(new Option("예제를 사용할 수 없습니다.", ""));
    showError(error.message);
  }
}

async function checkService() {
  try {
    const response = await fetch("/api/health");
    if (!response.ok) throw new Error();
    serviceStatus.textContent = "모델 준비 완료";
    serviceStatus.classList.add("ready");
  } catch {
    serviceStatus.textContent = "서버 연결 확인 필요";
    serviceStatus.classList.add("offline");
  }
}

imageFile.addEventListener("change", () => {
  const file = imageFile.files?.[0];
  if (!file) return;
  stopCamera();
  selectedUpload = null;
  activeSampleId = null;
  sampleSelect.value = "";
  if (!["image/jpeg", "image/png"].includes(file.type)) {
    predictButton.disabled = true;
    showError("JPG 또는 PNG 파일을 선택하세요.");
    return;
  }
  if (file.size > 15 * 1024 * 1024) {
    predictButton.disabled = true;
    showError("파일 크기는 15 MB 이하여야 합니다.");
    return;
  }
  setUpload(file, file.name, file.name);
});

sampleSelect.addEventListener("change", async () => {
  const sampleId = sampleSelect.value;
  if (!sampleId) return;
  stopCamera();
  selectedUpload = null;
  activeSampleId = sampleId;
  predictButton.disabled = true;
  clearResult();
  showError("");
  try {
    const response = await fetch(`/api/samples/${encodeURIComponent(sampleId)}/image`);
    if (!response.ok) throw new Error("예제 이미지를 불러오지 못했습니다.");
    const blob = await response.blob();
    setPreview(URL.createObjectURL(blob), "사전 지정 교육 예제", true);
    predictButton.disabled = false;
  } catch (error) {
    predictButton.disabled = true;
    showError(error.message);
  }
});

openCameraButton.addEventListener("click", async () => {
  showError("");
  if (!navigator.mediaDevices?.getUserMedia) {
    showError("이 브라우저에서 카메라를 사용할 수 없습니다. localhost 또는 HTTPS에서 열어주세요.");
    return;
  }
  stopCamera();
  try {
    activeStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
    video.srcObject = activeStream;
    video.hidden = false;
    await video.play();
    closeCameraButton.disabled = false;
    captureButton.hidden = false;
    openCameraButton.disabled = true;
  } catch (error) {
    stopCamera();
    showError(`카메라를 열지 못했습니다: ${error.message}`);
  }
});

closeCameraButton.addEventListener("click", stopCamera);

captureButton.addEventListener("click", () => {
  if (!activeStream || !video.videoWidth || !video.videoHeight) {
    showError("카메라 영상이 준비되지 않았습니다.");
    stopCamera();
    return;
  }
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext("2d");
  if (!context) {
    showError("촬영 화면을 처리할 수 없습니다.");
    stopCamera();
    return;
  }
  context.drawImage(video, 0, 0);
  stopCamera();
  canvas.toBlob((blob) => {
    if (!blob) {
      showError("촬영한 이미지를 만들지 못했습니다.");
      return;
    }
    imageFile.value = "";
    setUpload(blob, "camera-capture.jpg", "카메라 촬영 이미지");
  }, "image/jpeg", 0.94);
});

predictButton.addEventListener("click", async () => {
  predictButton.disabled = true;
  showError("");
  clearResult();
  try {
    let response;
    if (activeSampleId) {
      response = await fetch("/api/predict/sample", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sample_id: activeSampleId }),
      });
    } else if (selectedUpload) {
      const form = new FormData();
      form.append("file", selectedUpload.blob, selectedUpload.filename);
      response = await fetch("/api/predict", { method: "POST", body: form });
    } else {
      throw new Error("먼저 이미지 파일이나 예제를 선택하세요.");
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.detail || "이미지를 판정하지 못했습니다.");
    verdict.textContent = result.verdict;
    const scoreValue = result.defect_score;
    score.textContent = scoreValue.toFixed(3);
    scoreBar.style.width = `${Math.max(0, Math.min(100, scoreValue * 100))}%`;
    thresholdNote.textContent = `판정 기준 점수 ${result.decision_threshold.toFixed(3)} · 점수는 보정된 실제 불량 확률이 아닙니다.`;
    resultCard.classList.toggle("defect", result.label === 1);
    resultCard.hidden = false;
    currentResult = result;
    reportSection.hidden = false;
    if (activeSampleId) revealAnswerButton.hidden = false;
  } catch (error) {
    showError(error.message);
  } finally {
    predictButton.disabled = !activeSampleId && !selectedUpload;
  }
});

function reportPayload() {
  if (!currentResult) throw new Error("먼저 이미지를 검사하세요.");
  return {
    label: currentResult.label,
    model_score: currentResult.defect_score,
    decision_threshold: currentResult.decision_threshold,
    product_name: productNameInput.value.trim(),
    memo: memoInput.value.trim(),
  };
}

function setDraft(source, text) {
  currentDraftSource = source;
  draftSourceLabel.textContent = source === "gemini"
    ? "Gemini 실제 생성 결과"
    : "연습용 · 생성형 AI 미사용";
  draftText.value = text;
  draftEditor.hidden = false;
  reviewConfirmation.checked = false;
  downloadWordButton.disabled = true;
}

practiceDraftButton.addEventListener("click", () => {
  try {
    const data = reportPayload();
    const verdictText = data.label === 1 ? "불량" : "정상";
    const product = data.product_name || "미입력";
    const memo = data.memo || "추가 메모 없음";
    const text = [
      "[연습용 초안 · 생성형 AI 미사용]",
      `제품명: ${product}`,
      `모델 판정: ${verdictText}`,
      `분류 점수: ${data.model_score.toFixed(3)} (정확도 또는 보정된 실제 불량 확률이 아님)`,
      `판정 기준 점수: ${data.decision_threshold.toFixed(3)}`,
      `검사 메모: ${memo}`,
      "",
      "검사 결과는 KolektorSDD 금속 표면 데이터용 교육 모델의 참고 결과입니다. 임의 제품의 품질을 보증하거나 생산·안전 판정을 대신하지 않습니다. 담당자가 원본 사진과 현장 기준을 확인해야 합니다.",
    ].join("\n");
    setDraft("practice", text);
    reportStatus.classList.remove("error");
    reportStatus.textContent = "로컬 연습 초안을 만들었습니다. Gemini 생성 결과가 아닙니다.";
  } catch (error) {
    reportStatus.classList.add("error");
    reportStatus.textContent = error.message;
  }
});

geminiDraftButton.addEventListener("click", async () => {
  const apiKey = geminiKeyInput.value.trim();
  if (!apiKey) {
    reportStatus.classList.add("error");
    reportStatus.textContent = "Gemini API 키를 입력하세요. 연습 초안은 별도 버튼으로 만들 수 있습니다.";
    return;
  }
  if (!externalConsent.checked) {
    reportStatus.classList.add("error");
    reportStatus.textContent = "외부 전송 및 데이터 처리 안내를 확인하고 동의해 주세요.";
    return;
  }
  let payload;
  try {
    payload = reportPayload();
  } catch (error) {
    reportStatus.classList.add("error");
    reportStatus.textContent = error.message;
    return;
  }

  draftEditor.hidden = true;
  draftText.value = "";
  currentDraftSource = null;
  reviewConfirmation.checked = false;
  downloadWordButton.disabled = true;
  reportStatus.classList.remove("error");
  reportStatus.textContent = "Gemini API에 보고서 초안을 요청하고 있습니다…";
  geminiDraftButton.disabled = true;
  try {
    const response = await fetch("/api/report/gemini", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Gemini-Api-Key": apiKey,
      },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.detail || "Gemini 요청에 실패했습니다.");
    if (result.source !== "gemini" || typeof result.draft !== "string" || !result.draft.trim()) {
      throw new Error("Gemini가 유효한 생성 결과를 반환하지 않았습니다.");
    }
    setDraft("gemini", result.draft);
    reportStatus.textContent = `실제 Gemini 응답을 받았습니다 (${result.model}). 초안을 직접 확인·수정하세요.`;
  } catch (error) {
    reportStatus.classList.add("error");
    reportStatus.textContent = `Gemini 생성 실패: ${error.message}`;
  } finally {
    geminiDraftButton.disabled = false;
  }
});

clearKeyButton.addEventListener("click", () => {
  geminiKeyInput.value = "";
  reportStatus.classList.remove("error");
  reportStatus.textContent = "Gemini API 키를 브라우저 메모리에서 지웠습니다.";
});

for (const input of [productNameInput, memoInput]) {
  input.addEventListener("input", () => {
    if (!draftEditor.hidden) {
      draftEditor.hidden = true;
      draftText.value = "";
      currentDraftSource = null;
      reviewConfirmation.checked = false;
      downloadWordButton.disabled = true;
      reportStatus.textContent = "제품명 또는 메모가 변경되었습니다. 초안을 다시 생성하세요.";
    }
  });
}

draftText.addEventListener("input", () => {
  reviewConfirmation.checked = false;
  downloadWordButton.disabled = true;
  reportStatus.textContent = "초안이 수정되었습니다. 검토 확인 후 다운로드할 수 있습니다.";
});

reviewConfirmation.addEventListener("change", () => {
  downloadWordButton.disabled = !reviewConfirmation.checked || !draftText.value.trim();
});

downloadWordButton.addEventListener("click", async () => {
  if (!reviewConfirmation.checked || !draftText.value.trim() || !currentDraftSource) {
    reportStatus.classList.add("error");
    reportStatus.textContent = "초안을 확인하고 검토 확인란을 선택하세요.";
    return;
  }
  downloadWordButton.disabled = true;
  reportStatus.classList.remove("error");
  reportStatus.textContent = "검토된 Word 보고서를 준비하고 있습니다…";
  try {
    const response = await fetch("/api/report/word", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...reportPayload(),
        source: currentDraftSource,
        reviewed_text: draftText.value,
        reviewed: true,
      }),
    });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.detail || "Word 파일을 만들지 못했습니다.");
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "surface-inspection-report.docx";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    reportStatus.textContent = "검토된 Word 파일 다운로드를 시작했습니다.";
  } catch (error) {
    reportStatus.classList.add("error");
    reportStatus.textContent = `Word 다운로드 실패: ${error.message}`;
  } finally {
    downloadWordButton.disabled = !reviewConfirmation.checked;
  }
});

revealAnswerButton.addEventListener("click", async () => {
  if (!activeSampleId) return;
  revealAnswerButton.disabled = true;
  try {
    const response = await fetch(`/api/samples/${encodeURIComponent(activeSampleId)}/answer`);
    const answer = await response.json();
    if (!response.ok) throw new Error(answer.detail || "정답을 불러오지 못했습니다.");
    answerMessage.textContent = `예제 정답: ${answer.verdict}`;
    revealAnswerButton.hidden = true;
  } catch (error) {
    showError(error.message);
  } finally {
    revealAnswerButton.disabled = false;
  }
});

window.addEventListener("beforeunload", stopCamera);
window.addEventListener("pagehide", stopCamera);

checkService();
loadSamples();
