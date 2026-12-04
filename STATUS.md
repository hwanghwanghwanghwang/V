# 진행 상태

## 완료

- KolektorSDD에서 JPG와 같은 basename의 `_label.bmp`를 검사해 `labels.csv`를 생성했다. 399쌍을 확인했고, 정상 347개·불량 52개다. 이미지와 마스크는 모두 읽을 수 있고 쌍별 크기가 일치했다.
- seed 42로 부품 그룹 기준 train/validation/test를 35/7/8개 그룹, 279/56/64개 이미지로 분리했다. 그룹 교집합은 없고 StandardScaler는 train 279개만으로 fit했다.
- HOG+밝기 특징, `class_weight="balanced"` LogisticRegression을 CPU로 학습했다. validation에서 정한 임계값은 0.9574769다. Validation accuracy 0.875, 불량 precision 0.556, recall 0.625였다.
- 임계값 고정 후 잠금 test 64개에서 accuracy 0.719, 불량 precision 0.188, recall 0.375를 측정했고 오분류 18개를 기록했다. 점수가 낮아 운영·품질 보증용으로 사용할 수 없다.
- 모델, 공유 전처리 코드/규격, 그룹 분할, 평가와 오분류 기록 및 소수의 사전 지정 샘플을 저장했다. 원본 데이터와 전체 학습 산출물은 로컬 전용이다.
- FastAPI 검사 API와 반응형 대시보드, 이미지 업로드/샘플 추론, 점수 안내, 연습 보고서 편집·검토, Gemini 요청, Word 문서 생성 기능을 구현했다.
- `compileall`과 unittest 14개가 통과했다. 로컬 HTTP에서 health, 샘플/업로드 추론, 키 누락 오류, 검토 전 Word 거부 및 검토 후 Word 응답을 확인했다.
- 브라우저에서 업로드·샘플 검사, 연습 초안 편집, 모의 Gemini 키/요청 흐름 및 Word 요청 UI를 확인했다. Gemini 요청 본문에는 판정/점수/임계값/제품명/메모만 포함되고 키는 헤더로 전달됐다.
- 실제 MediaStream 형식의 모의 스트림으로 카메라 닫기와 촬영 후 트랙 정지를 확인했다. 좁은 화면에서 한 열 레이아웃도 확인했다.
- 2026-12-04 공식 Google 문서에서 `gemini-3.5-flash-lite`의 Stable 상태, Free Tier Standard 입·출력 요금 및 Interactions API 규격을 확인했다. 무료 티어 입력은 Google 제품 개선에 사용될 수 있음을 안내한다.

## 아직 확인하지 않은 항목 / 제한

- 사용자 API 키로 실제 Gemini 외부 호출을 하지 않았다. 모의 응답은 외부 API 성공을 증명하지 않는다.
- 물리 카메라/스마트폰을 사용한 실물 검증은 하지 않았다. 모의 MediaStream 브라우저 확인만 수행했다.
- 브라우저에서 Word 다운로드 응답은 확인했지만, 실제 저장 완료 이벤트는 통합 브라우저에서 확인하지 못했다.
- Vercel/FastAPI 배포 제한 및 실제 배포는 확인하지 않았다. GitHub 저장소에 게시하지 않았다.
- 잠금 test 성능은 낮다. 이 교육 모델로 실제 제조 품질이나 안전을 판정하지 않는다.

## 실행

Windows PowerShell에서 프로젝트 루트로 이동한 뒤:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m scripts.prepare_data
python -m scripts.train_model --seed 42
```

학습이 끝난 뒤 **별도 PowerShell**에서:

```powershell
.\.venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --reload
```

브라우저에서 `http://127.0.0.1:8000`을 연다. 상세 내용은 [README.md](./README.md)를 참고한다.
