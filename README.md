# 금속 표면 정상/불량 분류 교육용 대시보드

KolektorSDD JPG와 같은 basename의 `_label.bmp` 마스크로 CPU 기반 HOG+밝기 특징 및 LogisticRegression 분류기를 학습합니다. FastAPI 대시보드는 업로드·카메라·사전 지정 샘플을 학습 모델로 실제 판정합니다.

> 이 모델은 금속 표면 데이터용 교육 모델입니다. 임의 제품의 품질을 보증하지 않으며 생산/안전 판정에 사용하지 마세요. 현재 잠금 test 불량 precision은 0.188, recall은 0.375로 낮습니다.

## Windows 11 / Python 3.13 준비

PowerShell에서 프로젝트 루트로 이동한 뒤:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

## 학습 명령 (PowerShell)

프로젝트 루트에서 데이터 검사와 CPU 학습을 실행합니다. 학습은 `labels.csv`, 모델, 전처리 규격/코드, test 평가와 오분류 기록을 생성합니다.

```powershell
python -m scripts.prepare_data
python -m scripts.train_model --seed 42
```

## 대시보드 실행 명령 (별도 PowerShell)

학습이 끝난 뒤 다른 PowerShell 창에서 프로젝트 루트와 같은 가상환경을 활성화하고 앱 서버만 실행합니다.

```powershell
.\.venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --reload
```

브라우저에서 `http://127.0.0.1:8000`을 엽니다. 웹캠은 localhost 또는 HTTPS에서 사용하세요.

## 생성 산출물

- `labels.csv`: 원본 이미지/마스크 경로, 픽셀 규칙으로 산출한 정답, 그룹
- `artifacts/model.joblib`, `artifacts/features.py`: scaler·분류기·validation 임계값과 함께 보관한 전처리 코드
- `artifacts/preprocessing.json`: 학습/추론 공통 전처리 규격 및 코드 SHA-256
- `training_artifacts/splits.json`: 그룹 단위 분할 및 표본 목록 (로컬 전용)
- `training_artifacts/metrics.json`, `misclassified.csv`: validation/test 실측 지표와 오분류 표본 기록 (로컬 전용)
- `artifacts/sample_manifest.json`, `app/static/samples/`: test에서 정답별로 순서 고정해 뽑은 소수의 예제

`data/KolektorSDD/`와 `labels.csv`, `training_artifacts/`는 로컬 전용이며 `.gitignore`에서 제외합니다. 배포에는 모델, 전처리 규격, 사전 지정 샘플만 포함합니다.

## Gemini 보고서

Gemini API 키는 대시보드에 직접 입력하고 필요하면 **키 지우기**를 누릅니다. 키는 브라우저 저장소나 서버 파일에 저장하지 않습니다. 외부 요청은 검사 판정/분류 점수/임계값, 선택 제품명·메모만 전송하며 원본 사진은 포함하지 않습니다. 무료 티어 입력은 Google 제품 개선에 사용될 수 있습니다. Gemini 실패 시 실제 생성 초안으로 대체하지 않습니다. 초안은 반드시 사람이 수정·검토한 뒤 Word로 다운로드합니다.

2026-12-04 공식 문서 기준 `gemini-3.5-flash-lite`는 Stable이며 Free Tier의 Standard 입력/출력 토큰이 무료입니다. 실제 호출 한도는 사용자 project/계정에서 확인해야 합니다.

- [모델 및 가격](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite)
- [Interactions API](https://aistudio.google.com/api-reference/interactions-api/create-interaction)
- [API 키 안내](https://aistudio.google.com/docs/api-key)
- [호출 한도 안내](https://aistudio.google.com/docs/rate-limits)

## 테스트

```powershell
python -m unittest discover -s tests -p "test_*.py"
```

Gemini 외부 API 연결과 실제 카메라 장치는 사용자 키/장치가 있어야 별도로 검증할 수 있습니다. 테스트 모의 응답은 외부 API 연결의 성공을 의미하지 않습니다.
