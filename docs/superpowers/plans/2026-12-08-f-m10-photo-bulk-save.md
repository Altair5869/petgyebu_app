# 사진 결과 일괄 저장 (F-M10 확장) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 사진 결과가 2건 이상이면 체크 목록에서 고르고 고친 뒤 `POST /expenses/batch` 한 번으로 원자적으로 저장한다.

**Architecture:**
- 백엔드는 `ExpenseService`에 묶음 생성을 추가한다. 묶음 키에서 항목 키를 결정적으로 파생하고, 한 트랜잭션에 저장하며, 단건과 같은 재요청 규칙을 따른다.
- 앱은 사진 패널이 2건 이상 결과를 화면에 넘긴다(`onResults`). 화면이 목록 상태(값·체크·편집 중 인덱스)를 가지고 새 `PhotoBatchList`를 그린다. 줄을 고칠 때는 기존 입력 칸을 "목록 편집" 모드로 재사용한다.

**Tech Stack:** Spring Boot 4.1, Spring Data JDBC, `TransactionTemplate`, Bean Validation, Expo/React Native(web), Jest.

**Spec:** `docs/superpowers/specs/2026-12-08-f-m10-photo-bulk-save-design.md`. 선행 설계는 `2026-12-07-f-m10-photo-expense-autofill-design.md`이다.

**저장소와 브랜치** (`docs/07-branch-strategy.md`):
- 백엔드 `~/Desktop/petgyebu_backend_renewal`: 최신 `develop`에서 `feature/F-M10-batch-expenses`
- 앱 `~/Desktop/petgyebu_app`: 설계 브랜치 `docs/f-m10-photo-bulk-save-design`(설계·계획 커밋 포함)를 `feature/F-M10-photo-bulk-save`로 이름 바꿔 계속한다.

## Global Constraints

- 엔드포인트 `POST /api/v1/expenses/batch`(api-spec 경로 `/expenses/batch`), 인증 필요.
- 요청 `{ "expenses": [ { "amount", "expenseDate", "category"?, "memo"? } ] }`, 1~20건. 항목 규칙은 `POST /expenses`와 같다.
  - 비었거나 21건 이상이면 400 `INVALID_REQUEST`, field `expenses`.
  - 항목 오류는 field `expenses[i].<필드>`(i는 0부터).
- 응답 201 `{ "expenses": [지출 객체...] }`(요청 순서). 같은 사용자·키·본문의 재요청은 200으로 같은 목록을 돌려준다.
- 409 `IDEMPOTENCY_KEY_REUSED`: 같은 키에 항목 수나 내용이 다른 경우.
- 409 `MONTHLY_EXPENSE_LIMIT_EXCEEDED`: 묶음 저장 뒤 어느 달이든 1,000건을 넘는 경우. 0건 저장한다.
- 항목 키는 `UUID.nameUUIDFromBytes(("batch:" + K + ":" + i).getBytes(UTF_8))`이다. K는 요청 키의 정규 문자열(소문자)이다. DB 변경은 없다.
- 원자성: 모두 저장되거나 0건 저장된다. 탈퇴와 겹쳐 FK 위반이 나면 401 `UNAUTHORIZED`.
- 앱 문구:
  - 목록 버튼: `선택한 {N}건 저장`
  - 편집 모드 버튼: `목록에 반영`, `취소`
  - 날짜 추정 표시: `날짜 추정`
  - 성공: `{N}건을 저장했어요`. 이번 달이 아닌 건이 있으면 `. 이번 달이 아닌 {K}건은 월별 통계에서 볼 수 있어요`를 덧붙인다.
  - 오류: 항목 필드 오류는 `{i+1}번째 지출의 값을 확인해 주세요`. 그 밖은 기존 `errorMessage(e, SAVE_UNCONFIRMED)`이고, 409 상한 문구도 기존 그대로다.
- 성공 뒤 1.5초(`PHOTO_SAVE_DONE_DELAY_MS`) 동안 잠그고 이전 화면으로 돌아간다. 1건 결과 흐름(#55)은 바꾸지 않는다.
- `@apps-in-toss/web-framework`는 `.web` 파일에서만 쓴다. 토큰·사진은 로그에 남기지 않는다.

## Review Focus

1. **시간 초과 뒤 같은 묶음을 재시도**: 사용자는 중복 없이 성공을 기대한다. → BB1 "같은 키·같은 본문 재요청 200, 같은 id·순서" 테스트. AB3 "실패 뒤 같은 체크·값으로 다시 누르면 같은 키" 테스트.
2. **이미 고친 값이 다른 키로 섞이는 경우**: 줄을 고친 뒤 다시 저장하면 새 키여야 한다. 옛 키로 보내면 409 혼란이 생긴다. → AB1 키 갱신 규칙(본문 문자열 비교) 테스트.
3. **묶음이 두 달에 걸치고 한 달만 상한에 닿음**: 0건 저장과 409를 기대한다. → BB1 테스트.
4. **편집 중에 체크박스를 끄거나 새 사진을 읽음**: 편집이 정리되고 꺼진 건이 저장되지 않아야 한다. → AB3 테스트.
5. **항목 수가 적은 재요청(앞 n개가 같음)**: 409를 기대한다. → BB1 테스트(키 `i=n` 존재 확인).

---

## 백엔드 (`feature/F-M10-batch-expenses`)

### Task BB1: 묶음 생성 서비스

**Files:**
- Modify: `src/main/java/org/altair/petgyebu_backend_renewal/expense/ExpenseService.java`
- Modify(필요 시): `expense/ExpenseRepository.java`(키 목록으로 한 번에 조회하는 쿼리)
- Test: `src/test/java/org/altair/petgyebu_backend_renewal/expense/ExpenseBatchServiceTests.java`(또는 기존 API 테스트 형식의 통합 테스트)

**Interfaces:**
- Produces:
  - `record BatchResult(List<Expense> expenses, boolean created)`
  - `BatchResult ExpenseService.createAll(long userId, List<ExpenseRequest> requests, String idempotencyKey)`. 요청은 컨트롤러에서 이미 검증됐다.
  - `static UUID ExpenseService.itemKey(UUID batchKey, int index)`(package-private, 테스트용)

- [ ] **Step 1: 실패하는 테스트 작성** (DB를 쓰는 통합 테스트. 기존 `ExpenseIdempotencyApiTests`의 준비 방식을 따른다)
  - **정상 저장**: 3건이 요청 순서대로 저장되고 `created=true`다.
  - **같은 키 재요청**: 같은 키·같은 본문으로 다시 부르면 `created=false`, 같은 id, 같은 순서이고 행 수가 늘지 않는다.
  - **본문이 다른 재요청**(409)
    - 같은 키에 한 항목의 금액만 다르다.
    - 같은 키에 항목이 더 적다(앞 2개는 같음).
    - 같은 키에 항목이 더 많다.
  - **월 상한**: 11월이 999건인 상태에서 11월 2건과 12월 1건을 보내면 409 `MONTHLY_EXPENSE_LIMIT_EXCEEDED`이고 0건이 저장된다.
  - **원자성**: 저장 도중 실패하면(예: FK 트리거, `CategoryGoalApiTests`의 트리거 방식) 0건 저장되고 401이다.
  - **키 없는 요청**: 키가 없으면 매번 새로 저장된다.
  - **키 형식 오류**: 키가 UUID가 아니면 400 `INVALID_REQUEST` field `Idempotency-Key`다(`ExpenseFields.idempotencyKey`).
- [ ] **Step 2: 실행 → 실패 확인** `./gradlew test --tests '*ExpenseBatch*'`
- [ ] **Step 3: 구현**
  - **순서**
    1. 키를 해석한다.
    2. 키가 있으면 항목 키 0..n과 키 n을 한 번에 조회한다.
    3. 기존 행이 하나라도 있으면 재요청으로 판정한다. 키 n이 있거나, 0..n-1 중 빠진 것이 있거나, `sameContentAs`가 하나라도 거짓이면 409다. 아니면 기존 행을 순서대로 돌려준다(200).
    4. 없으면 달별로 묶어 `count + 추가 수 > 1000`인지 확인한다.
    5. `TransactionTemplate` 안에서 모두 insert한다.
  - **unique 위반**: 트랜잭션 밖에서 다시 조회해 3번 규칙으로 판정한다.
  - **FK 위반**: 401로 바꾼다.
  - 단건 `create`는 바꾸지 않는다.
- [ ] **Step 4: 실행 → 통과 확인**. 그다음 `./gradlew test` 전체도 통과해야 한다.
- [ ] **Step 5: 커밋** `feat: create a batch of expenses atomically (F-M10)`

### Task BB2: 묶음 API와 문서

**Files:**
- Modify: `expense/ExpenseController.java`(`POST /expenses/batch`)
- Create: `expense/ExpenseBatchRequest.java`. `record ExpenseBatchRequest(@NotNull @Size(min = 1, max = 20) @Valid List<ExpenseRequest> expenses)`이고, 메시지는 기존 한국어 메시지 형식을 따른다.
- Test: `expense/ExpenseBatchApiTests.java`
- Modify: `docs/00-renewal-development-guide.md`(API 표와 개수), `docs/08-feature-implementation-map.md`(행 추가와 합계)

**Interfaces:**
- Consumes: BB1 `createAll`
- Produces: 201 또는 200 응답 `{ "expenses": [ExpenseResponse...] }`. `ExpenseController.ExpenseResponse`를 재사용한다.

- [ ] **Step 1: 실패하는 테스트 작성**
  - **응답 코드**: 정상 요청은 201이고 본문 순서가 요청과 같다. 재요청은 200이다.
  - **묶음 크기**: 0건은 400 field `expenses`, 21건도 400 field `expenses`, 20건은 201이다.
  - **항목 오류 경로**: 두 번째 항목 금액이 0이면 400이고 fields에 `expenses[1].amount`가 있다.
  - **body·인증 오류**: `expenses`가 없으면 400 field `expenses`, 토큰이 없으면 401이다.
- [ ] **Step 2: 실패 확인 → Step 3: 구현 → Step 4: `./gradlew test` 통과 확인**
- [ ] **Step 5: 커밋** `feat: add the batch expense API (F-M10)`, 문서 커밋 `docs: describe the batch expense API (F-M10)`

---

## 앱 (`feature/F-M10-photo-bulk-save`)

### Task AB1: 묶음 API 호출과 순수 함수

**Files:**
- Modify: `src/api/client.ts`(`createExpenses`), `src/api/types.ts`
- Create: `src/lib/photo-batch.ts`
- Test: `__tests__/photo-batch-test.ts`, `__tests__/api-client-test.ts`(케이스 추가)

**Interfaces:**
- Produces:
  - `api.createExpenses(body: NewExpense[], idempotencyKey: string): Promise<Expense[]>`
    - `POST /expenses/batch`에 `{ expenses: body }`를 보내고 응답의 `expenses`를 돌려준다.
    - 헤더는 `Idempotency-Key`다.
  - `type BatchRow = { item: PhotoScanItem; checked: boolean }`
  - `batchRowsFrom(items: PhotoScanItem[]): BatchRow[]`: 모두 `checked: true`로 만든다.
  - `rowWithDraft(row: BatchRow, draft: ExpenseDraft): BatchRow | null`
    - 입력 칸 값을 그 줄에 반영하고 `checked: true`로 만든다.
    - 금액이나 메모가 무효면 `null`을 돌려준다(`parseAmountInput`, `parseMemo` 재사용).
    - 반영하면 `dateEstimated: false`가 된다. 사용자가 확인했기 때문이다.
  - `batchBody(rows: BatchRow[]): NewExpense[]`
    - 체크된 줄만 순서대로 담는다.
    - category가 null이면 `'OTHER'`, merchant가 빈 값이면 `memo: null`이다.
  - `batchSavedMessage(saved: { expenseDate: string }[], today: string): string`
  - `batchErrorMessage(e: unknown): string`: 400 `INVALID_REQUEST`의 field가 `expenses[i]...`이면 `{i+1}번째 지출의 값을 확인해 주세요`를 돌려준다. 그 밖은 `errorMessage(e, SAVE_UNCONFIRMED)`다.
  - `rowLabel(row: BatchRow): string`: `scanItemLabel`에 카테고리 라벨(null이면 '기타')을 더한다. 예: `12월 5일, GS25, 3,200원, 기타`

- [ ] **Step 1: 실패하는 테스트 작성**
  - `batchBody`: 체크 해제된 줄을 빼고, null 카테고리를 OTHER로, 순서를 유지한다.
  - `rowWithDraft`
    - 금액 `'12,000'`과 날짜·카테고리·메모가 반영되고, `dateEstimated`는 false, `checked`는 true다.
    - 금액이 `''`이면 null이다.
  - `batchSavedMessage`(today `2026-12-08`)
    - 3건이 모두 12월이면 `3건을 저장했어요`
    - 11월 1건과 12월 2건이면 `3건을 저장했어요. 이번 달이 아닌 1건은 월별 통계에서 볼 수 있어요`
    - 2025년 건도 "이번 달 아님"으로 센다.
  - `batchErrorMessage`: field `expenses[2].amount`인 ApiError면 `3번째 지출의 값을 확인해 주세요`다. 409 상한은 기존 상한 문구다.
  - 클라이언트: 경로·본문·헤더를 확인하고, 응답에서 `expenses` 배열을 꺼내는지 확인한다.
- [ ] **Step 2: 실패 확인 → Step 3: 구현 → Step 4: `npx jest __tests__/photo-batch-test.ts __tests__/api-client-test.ts` 통과 확인**
- [ ] **Step 5: 커밋** `feat: add the batch save call and its helpers (F-M10)`

### Task AB2: 체크 목록 컴포넌트

**Files:**
- Create: `src/components/photo-batch-list.tsx`
- Test: `__tests__/photo-batch-list-test.tsx`(컴포넌트만 렌더)

**Interfaces:**
- Consumes: AB1 `BatchRow`, `rowLabel`
- Produces: `PhotoBatchList` props
  ```ts
  {
    rows: BatchRow[];
    editingIndex: number | null;
    disabled: boolean;      // 저장 중이거나 닫히는 중
    saving: boolean;
    onToggle: (index: number) => void;
    onEdit: (index: number) => void;
    onSave: () => void;
  }
  ```
- 동작
  - 줄마다 체크박스가 있다. `accessibilityRole="checkbox"`, `accessibilityState={{ checked }}`이고, 라벨은 `rowLabel(row)`다.
  - 줄 본문은 버튼이다. 라벨은 `${rowLabel(row)} 고치기`다.
  - `dateEstimated`인 줄은 `날짜 추정`을 보인다. 편집 중인 줄은 강조한다.
  - 하단 버튼은 `선택한 {N}건 저장`이다. N=0이거나, 편집 중이거나, `disabled`면 막는다. `saving`이면 로딩을 보인다.

- [ ] **Step 1: 실패하는 테스트 작성**
  - 체크박스와 고치기 버튼을 누르면 각각 콜백이 해당 인덱스로 불린다.
  - N 표시가 맞고, 0건이면 저장 버튼이 막힌다.
  - 편집 중이면 저장 버튼이 막힌다.
  - 날짜 추정 표시가 보인다.
- [ ] **Step 2~4: 실패 확인 → 구현 → 통과 확인**
- [ ] **Step 5: 커밋** `feat: add the photo result checklist (F-M10)`

### Task AB3: 화면 통합

**Files:**
- Modify: `src/components/photo-fill-panel.tsx`
  - 2건 이상 결과는 `onResults(items)`로 넘긴다. 패널의 목록 렌더링과 `savedIndexes` prop은 없앤다.
  - 1건 결과는 기존 `onFill(item, 0, 1)`을 유지한다.
- Modify: `src/app/expenses/new.tsx`
- Test: `__tests__/new-expense-photo-test.tsx`. 기존 다건 테스트(저장됨 표시, 한 건씩 저장)는 새 흐름으로 바꾼다.

**Interfaces:**
- Consumes: AB1 전부, AB2 `PhotoBatchList`
- `PhotoFillPanel`의 새 props: `onResults: (items: PhotoScanItem[]) => void`. `onFill`은 1건용으로 남긴다.
- 화면 상태
  - `rows: BatchRow[]`, `editingIndex: number | null`
  - 묶음 시도 `batchAttempt: { input: string; key: string } | null`. 본문 JSON이 같으면 키를 재사용하고 다르면 `randomUUID()`를 쓴다.
- 동작(설계 §4)
  - **목록 표시**: `onResults`면 `rows`를 설정하고, 입력 칸은 비운 상태로 둔다.
  - **편집 시작**: 고치기를 누르면 `editingIndex`를 설정하고 `draftFromScanItem(rows[i].item)`로 입력 칸을 채운다. 날짜 추정 안내도 기존 규칙대로 보인다.
  - **편집 모드 하단**: 저장 버튼 대신 `목록에 반영`과 `취소`를 보인다.
    - `목록에 반영`: `rowWithDraft`가 null이면 기존 금액·메모 오류 표시처럼 두고 반영하지 않는다. 아니면 그 줄을 갱신하고 편집을 끝낸 뒤 입력 칸을 초기화한다.
    - `취소`: 편집을 끝내고 입력 칸을 초기화한다.
  - **편집 중 체크박스 해제**: 그 줄이 편집 중이면 편집을 끝낸다.
  - **새 사진 읽기**(`onNewScan`): `rows`, `editingIndex`, `batchAttempt`를 비운다.
  - **일괄 저장**: `api.createExpenses(batchBody(rows), key)`를 부른다.
    - 성공: `batchSavedMessage`를 보이고, 잠그고, 1.5초 뒤 `router.back()`한다. #55의 `finishing`과 타이머, unmount 가드를 재사용한다.
    - 실패: 목록은 그대로 두고 `formError`에 `batchErrorMessage(e)`를 보인다.
  - **목록이 있고 편집 중이 아닐 때**: 하단 [저장] 버튼은 숨긴다. 그 상태의 입력 칸은 직접 입력용이 아니다. 지출을 따로 직접 입력하려면 화면을 다시 연다(내 결정).
- [ ] **Step 1: 실패하는 테스트 작성**
  - **목록 표시**: 3건 결과면 체크박스 3개가 모두 checked이고 `선택한 3건 저장`이 보이며, [저장] 버튼은 없다.
  - **체크 해제**: 한 줄을 끄면 `선택한 2건 저장`이 되고, 저장 시 `createExpenses`에 2건만 순서대로 간다.
  - **고치기**
    - 고치기 → 금액 `9,000`으로 수정 → `목록에 반영`하면 줄 라벨에 `9,000원`이 보이고, 저장 본문에 9000이 담긴다.
    - 고치기 → `취소`하면 값이 그대로다.
    - 편집 중에는 `선택한 N건 저장`이 막힌다.
  - **성공**: `3건을 저장했어요...` 문구를 보이고, fake timers로 1.5초 뒤 `router.back`이 호출된다.
  - **실패 후 재시도**: 첫 호출이 `RequestTimeoutError`면 목록이 남고 오류 문구가 보인다. 다시 누르면 같은 키로 호출된다.
  - **새 스캔**: 목록이 사라진다.
  - **1건 결과**: #55 동작이 그대로다(기존 테스트 유지).
- [ ] **Step 2~4**: 실패 확인 → 구현 → `npm run lint && npm run typecheck && npm test` 통과 확인. `npx expo export --platform ios`(scratchpad 출력, 끝나면 삭제)도 확인한다.
- [ ] **Step 5: 커밋** `feat: save the checked photo results in one batch (F-M10)`

### Task AB4: 문서

**Files:** `docs/api-spec.md`(지출 API에 `POST /expenses/batch`), `docs/02-requirements-features.md`(F-M10 흐름: 2건 이상은 체크 목록과 일괄 저장)

- [ ] **Step 1**: 설계 §4·§5와 Global Constraints 값을 그대로 적는다.
- [ ] **Step 2**: `npm run lint` 통과 후 커밋 `docs: document batch saving of photo results (F-M10)`

---

## 출시 순서

1. 백엔드 PR → CI → squash merge.
2. 출시 PR `release: v0.6.0`(develop → main, merge commit) → 태그 `v0.6.0` → 배포. 태그 배포가 `startup_failure`면 `main`에서 수동으로 Deploy를 실행한다.
3. 스모크
   - `POST /expenses/batch`를 토큰 없이 보내면 401이다.
   - 빈 본문을 인증해서 보내는 확인은 생략한다(운영 계정 토큰 없음).
4. 앱 PR(백엔드 PR 링크) → CI → merge → `npm run build:ait`.
5. 사용자: 업로드, QR 확인, 재검수.
