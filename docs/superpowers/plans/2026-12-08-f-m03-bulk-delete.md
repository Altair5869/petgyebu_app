# 지출 일괄 삭제 (F-M03 확장) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 월별 통계(목록 탭, 달력의 그날 목록)와 카테고리별 지출 목록에서 여러 지출을 골라 `POST /expenses/batch-delete` 한 번으로 원자적으로 지운다.

**Architecture:**
- 백엔드는 한 문장 `DELETE ... WHERE user_id AND id IN (...)`로 지우고 `{deletedCount}`를 돌려준다.
- 앱은 재사용 가능한 선택 훅과 선택 가능한 줄·하단 바를 만들고, 두 화면에 붙인다. 삭제 뒤에는 그 화면의 모든 데이터를 강제로 다시 불러온다.

**Tech Stack:** Spring Boot 4.1, Spring Data JDBC, Bean Validation, Expo/React Native(web), Jest, Maestro.

**Spec:** `docs/superpowers/specs/2026-12-08-f-m03-bulk-delete-design.md`

**저장소와 브랜치:**
- 백엔드는 최신 `develop`에서 `feature/F-M03-batch-delete`를 만든다.
- 앱은 설계 브랜치 `docs/f-m03-bulk-delete-design`를 `feature/F-M03-bulk-delete`로 이름 바꿔 계속한다.

## Global Constraints

- **API:** `POST /api/v1/expenses/batch-delete`(api-spec 경로 `/expenses/batch-delete`), 인증 필요.
  - 요청 `{ "ids": [양의 정수...] }`, 1~100개. 중복은 하나로 본다.
  - 비었거나, 101개 이상이거나, 0 이하이거나, 정수가 아니면 400 `INVALID_REQUEST`(field `ids` 또는 `ids[i]`).
  - 응답 200 `{ "deletedCount": n }`. 없는 ID와 다른 사용자의 ID는 건너뛰고 404를 내지 않는다. 한 문장이라 원자적이다.
- **선택:** 한 번에 최대 100건까지 고를 수 있다.
  - 넘으면 막고 `한 번에 100건까지 삭제할 수 있어요`를 보인다.
  - [전체 선택]은 불러온 지출 중 위에서부터 100건까지만 고른다.
- **문구:**
  - 버튼: `선택`, `취소`, `전체 선택`, `전체 해제`, 하단 `{N}건 삭제`
  - 확인 창: 제목 `{N}건을 삭제할까요?`, 내용 `삭제하면 되돌릴 수 없어요.`, 버튼 `삭제`(destructive, 기존 `confirm`)
  - 성공 문구: `{N}건을 삭제했어요`. N은 서버의 `deletedCount`다.
  - 실패 문구: 기존 `errorMessage` 규칙을 따른다.
- **선택이 풀리는 경우:** 줄을 누르면 체크만 바뀐다. 선택 모드는 [취소], 월·탭·달력 날짜 변경, 화면 이탈, 삭제 성공 때 풀린다.
- **삭제 뒤 다시 불러오기:**
  - 월별 통계 화면은 목록, 통계, 목표, 달력 합계, 그날 목록을 탭과 관계없이 모두 다시 불러온다.
  - 카테고리별 지출 화면은 목록, 통계, 목표를 다시 불러온다.
- **접근성:** 체크박스는 role `checkbox`, `checked` 상태, 누름 영역 44px 이상이다. 라벨은 기존 줄 라벨(`${title}, ${subtitle}, ${amount}`)을 쓴다.
- 이 화면들은 네이티브에도 있다. 플랫폼 분기는 없다.

## Review Focus

1. **선택 중에 "더 불러오기"로 줄이 늘어남:** 새 줄은 선택되지 않은 채 추가돼야 하고, 기존 선택은 유지돼야 한다. → AD1 훅 테스트
2. **삭제 성공 뒤 다른 탭의 데이터가 옛 값으로 남음:** 달력 합계와 목록이 모두 새로 불러와져야 한다. → AD3 테스트(각 hook의 reload 호출 확인)
3. **확인 창에서 취소:** API 호출이 없어야 하고 선택이 유지돼야 한다. → AD3 테스트
4. **다른 사용자 ID나 이미 지워진 ID가 섞임:** 남의 지출은 남고, 개수에서 빠져야 한다. → BD1 테스트
5. **101번째 선택:** 막히고 안내가 보여야 한다. → AD1 테스트

---

### Task BD1: 일괄 삭제 API (백엔드)

**Files:**
- Modify: `expense/ExpenseRepository.java`(`int deleteAllByIds(long userId, Collection<Long> ids)`, `@Modifying @Query("DELETE FROM expenses WHERE user_id = :userId AND id IN (:ids)")`)
- Modify: `expense/ExpenseService.java`(`int deleteAll(long userId, List<Long> ids)`. 중복을 제거하고 저장소를 부른다)
- Modify: `expense/ExpenseController.java`(`POST /expenses/batch-delete` → 200 `{deletedCount}`)
- Create: `expense/ExpenseBatchDeleteRequest.java`
  - `record ExpenseBatchDeleteRequest(@NotNull @Size(min = 1, max = 100) List<@NotNull @Positive Long> ids)`
  - 메시지는 저장소의 한국어 형식을 따른다.
- Test: `expense/ExpenseBatchDeleteApiTests.java`
- Docs: 백엔드 `docs/00`(API 표와 개수), `docs/08`(행과 합계), `docs/06`(개수 이력이 있으면 갱신)

- [ ] **Step 1: 실패하는 테스트 작성**
  - 내 지출 3건 중 2건을 지우면 200 `{"deletedCount":2}`이고 남은 1건이 조회된다.
  - 다른 사용자 지출 ID를 섞어도 그 지출은 남고 `deletedCount`에서 빠진다.
  - 없는 ID와 같은 ID를 두 번 넣어도 한 번만 센다.
  - 0개는 400 field `ids`, 101개도 400 field `ids`, 100개는 200이다.
  - 0과 -1은 400이고 field가 `ids[i]`다. `[null]`도 400이다.
  - 토큰이 없으면 401이다.
- [ ] **Step 2~4:** 실패 확인 → 구현 → `./gradlew test` 전체 통과
- [ ] **Step 5: 커밋** `feat: add the batch expense delete API (F-M03)`, `docs: describe the batch delete API (F-M03)`

### Task AD1: API 호출과 선택 훅 (앱)

**Files:**
- Modify: `src/api/client.ts`(`deleteExpenses(ids: number[]): Promise<{ deletedCount: number }>`)
- Create: `src/hooks/use-expense-selection.ts`
- Test: `__tests__/use-expense-selection-test.ts`, `__tests__/api-client-test.ts`(케이스 추가)

**Interfaces:**
- Produces:
  - `api.deleteExpenses(ids)`: `POST /expenses/batch-delete`에 `{ ids }`를 보낸다.
  - `MAX_BATCH_DELETE = 100`
  - `useExpenseSelection()`은 다음을 돌려준다.
    - 상태: `{ active: boolean; selected: ReadonlySet<number>; limitHit: boolean }`
    - 동작: `start(): void`, `cancel(): void`, `toggle(id: number): void`, `selectAll(ids: number[]): void`, `clearAll(): void`
    - `toggle`: 이미 100건이면 추가하지 않고 `limitHit = true`로 둔다. 해제는 언제나 된다.
    - `selectAll`: 앞에서부터 100건까지 고른다. 잘렸으면 `limitHit = true`다.
    - `cancel`: 모드를 끄고 선택과 `limitHit`을 비운다.
  - `LIMIT_MESSAGE = '한 번에 100건까지 삭제할 수 있어요'`
- [ ] **Step 1: 실패하는 테스트 작성**(`renderHook`)
  - `start` → `toggle(1)`, `toggle(2)`, `toggle(1)`이면 selected는 {2}다.
  - 100건 선택 뒤 101번째 `toggle`은 무시되고 `limitHit`이 true가 된다. 이때 한 건을 해제할 수 있다.
  - 150개로 `selectAll`하면 앞 100건이 선택되고 `limitHit`이 true다.
  - `cancel`하면 모든 상태가 초기화된다.
  - 줄이 늘어난 뒤(다른 ID로 `selectAll`하지 않고 `toggle`만 해도) 기존 선택이 유지된다.
  - 클라이언트: 경로·본문·응답을 확인한다.
- [ ] **Step 2~4:** 실패 확인 → 구현 → `npx jest` 통과
- [ ] **Step 5: 커밋** `feat: add the batch delete call and a selection hook (F-M03)`

### Task AD2: 선택 가능한 줄과 하단 바 (앱)

**Files:**
- Modify: `src/components/expense-row.tsx`. 선택 props를 선택적으로 추가한다: `selection?: { checked: boolean; onToggle: () => void }`.
  - 있으면 줄 앞에 44px 체크박스를 보이고, 줄 전체는 role `checkbox`(label 동일, `checked`)로 동작한다. 줄을 누르면 `onToggle`이다.
  - 없으면 지금과 같다.
- Create: `src/components/selection-bar.tsx`
  - props: `{ count: number; limitHit: boolean; allSelected: boolean; deleting: boolean; onSelectAll: () => void; onClearAll: () => void; onCancel: () => void; onDelete: () => void }`
  - 위쪽 줄에 [전체 선택]/[전체 해제]와 [취소]를 둔다.
  - 아래쪽에 `{N}건 삭제` 버튼을 둔다. 0건이거나 `deleting`이면 막는다(loading).
  - `limitHit`이면 `LIMIT_MESSAGE`를 보인다.
  - 체크 표시는 `photo-batch-list`처럼 장식으로 숨긴다(aria-hidden 등).
- Test: `__tests__/expense-row-test.tsx`(있으면 확장), `__tests__/selection-bar-test.tsx`
- [ ] **Step 1: 실패하는 테스트 작성**
  - `selection`이 있으면 role checkbox와 checked가 보이고, 누르면 `onToggle`이 불리고 기존 `onPress`는 불리지 않는다.
  - `selection`이 없으면 기존 동작 그대로다.
  - 바: N 표시, 0건이면 막힘, `deleting`이면 막힘, `limitHit` 문구, 전체 선택/해제 라벨 전환, 각 콜백.
- [ ] **Step 2~4 → Step 5: 커밋** `feat: make expense rows selectable and add the selection bar (F-M03)`

### Task AD3: 화면 통합 (앱)

**Files:**
- Modify: `src/app/expenses/index.tsx`(목록 탭과 달력의 그날 목록), `src/app/expenses/by-category.tsx`
- Test: `__tests__/month-expenses-screen-test.tsx`, by-category 화면 테스트 파일(있는 것을 확장)

**Interfaces:**
- Consumes: AD1 `deleteExpenses`, `useExpenseSelection`, `LIMIT_MESSAGE`. AD2의 `ExpenseRow` selection prop과 `SelectionBar`.
- 동작(설계 §4)
  - 목록에 항목이 1건 이상이면 헤더에 [선택]을 보인다.
  - 선택 모드면 줄에 selection prop을 넘기고, 목록 아래 고정 영역에 `SelectionBar`를 둔다.
  - [전체 선택]은 그 목록의 지금 `items` ID로 `selectAll`한다.
  - [N건 삭제]는 `confirm`을 띄우고, true면 `deleteExpenses([...selected])`를 부른다.
    - 성공: `cancel()`, 그 화면의 모든 reload(월별 화면은 `stats`, `list`, `goals`, `totals`, `day`의 reload), `{N}건을 삭제했어요` 문구.
    - 실패: 선택을 유지하고 `errorMessage(e, …)`를 보인다.
  - 월·탭·달력 날짜를 바꾸면 `cancel()`한다.
- [ ] **Step 1: 실패하는 테스트 작성**
  - [선택] → 두 줄 체크 → `2건 삭제` → 확인 true면 `deleteExpenses`가 [id1, id2]로 불리고, 모든 reload가 불리고, `2건을 삭제했어요`가 보이며, 선택 모드가 끝난다.
  - 확인 false면 호출이 없고 선택이 유지된다.
  - 실패하면 선택이 유지되고 오류 문구가 보인다.
  - 선택 모드에서 줄을 누르면 `router.push`가 불리지 않는다.
  - 월을 바꾸면 선택 모드가 끝난다.
  - 카테고리 화면에서도 같은 흐름이 핵심 1건 동작한다.
- [ ] **Step 2~4:** 실패 확인 → 구현 → `npm run lint && npm run typecheck && npm test` 통과. `npx expo export --platform ios`(scratchpad, 끝나면 삭제)도 확인한다.
- [ ] **Step 5: 커밋** `feat: select and delete several expenses at once (F-M03)`

### Task AD4: 문서와 Maestro 시나리오 (앱)

**Files:**
- Modify: `docs/api-spec.md`(`POST /expenses/batch-delete`), `docs/02-requirements-features.md`(F-M03 삭제 행)
- Create: `.maestro/expenses/bulk-delete.yaml`
  - 기존 `edit-and-delete.yaml`과 `subflows`의 진입 방식을 따른다.
  - 흐름: 지출 2건을 기록한 뒤 월별 통계 → 선택 → 두 줄 체크 → `2건 삭제` → 삭제 확인 → `2건을 삭제했어요`가 보이고 목록이 빈다.
- [ ] **Step 1**: 문서와 시나리오를 작성한다. 컨트롤러가 iOS 시뮬레이터와 로컬 백엔드에서 시나리오를 실행하므로, 구현자는 YAML 문법과 기존 시나리오와의 일관성만 확인한다.
- [ ] **Step 2**: `npm run lint` 통과 후 커밋 `docs: document bulk deletion and add its Maestro flow (F-M03)`

---

## 출시 순서

1. 백엔드 PR → CI → squash merge.
2. 출시 PR `release: v0.7.0` → 태그 → 배포 → 스모크(`batch-delete` 토큰 없음 → 401).
3. `main` → `develop` 동기화 PR을 merge commit으로 병합한다.
4. 앱 PR → CI → merge → `.ait` 빌드.
