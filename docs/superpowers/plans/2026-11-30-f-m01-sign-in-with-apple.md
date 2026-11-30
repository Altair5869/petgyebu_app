# Sign in with Apple 구현 계획 (F-M01)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** iOS에서 Apple로 로그인하고, Apple 계정 탈퇴 시 재인증 → 서버의 Apple 토큰 철회 → 계정 삭제까지 끝낸다.

**Architecture:** 로그인은 카카오·구글과 같은 경로(`POST /auth/login/apple`, credential = identity token, 서버는 Apple JWKS로 검증)다. 탈퇴는 앱이 Apple 재인증으로 받은 authorization code를 `DELETE /users/me` 본문에 넣고, 서버가 코드 교환 → `sub` 확인 → 리프레시 토큰 철회 → 기존 삭제 트랜잭션 순으로 처리한다. Apple 토큰은 저장하지 않는다.

**Tech Stack:** 백엔드 Spring Boot(Java, Nimbus JOSE, RestClient, Testcontainers), 앱 Expo SDK 58 + `expo-apple-authentication`, Jest, Maestro.

**Spec:** `docs/superpowers/specs/2026-11-30-f-m01-sign-in-with-apple-design.md` (앱 저장소). 실행자는 스펙과 이 계획을 함께 읽는다.

**저장소와 브랜치**
- 백엔드: `~/Desktop/petgyebu_backend_renewal`, 최신 `develop`에서 `feature/F-M01-sign-in-with-apple`
- 앱: `~/Desktop/petgyebu_app`, 최신 `develop`에서 `feature/F-M01-sign-in-with-apple`. 스펙·계획 문서는 이 브랜치의 첫 커밋으로 넣는다.
- 순서: 백엔드 Task 1–4 → 백엔드 PR 병합·배포 → 앱 Task 5–8 → 앱 PR. 두 PR 본문은 서로 링크한다(`docs/07-branch-strategy.md`).

## Global Constraints

- Apple 로그인은 iOS 전용. Android에는 버튼이 없다.
- Apple에 이름·이메일을 요청하지 않는다: `requestedScopes: []`.
- Apple identity token 검증: RS256, `iss` = `https://appleid.apple.com`, `aud` = 클라이언트 ID(번들 ID `com.altair.petgyebu`), 만료 확인, 반환은 `sub`. JWKS `https://appleid.apple.com/auth/keys`.
- 코드 교환 `POST {base}/auth/token`(`grant_type=authorization_code`), 철회 `POST {base}/auth/revoke`(`token_type_hint=refresh_token`), base 기본값 `https://appleid.apple.com`. 둘 다 `application/x-www-form-urlencoded`.
- client secret JWT: ES256, 헤더 `kid` = 키 ID, `iss` = 팀 ID, `sub` = 클라이언트 ID, `aud` = `https://appleid.apple.com`, `iat` = 지금, `exp` = 지금 + 5분. 요청마다 새로 만든다.
- 오류 계약: 코드 없음·빈 값 `400 INVALID_REQUEST`(`appleAuthorizationCode`), `invalid_grant`·id_token 검증 실패·`sub` 불일치 `400 APPLE_REAUTH_FAILED`(삭제 안 함), Apple 장애·타임아웃·키 설정 누락·그 밖의 Apple 오류 `503 SOCIAL_LOGIN_UNAVAILABLE`(삭제 안 함). 탈퇴 경로에서 401은 "우리 세션 무효"에만 쓴다.
- 순서: Apple 철회가 성공한 뒤에만 DB 삭제. 철회는 DB 트랜잭션 밖에서 한다.
- `PETGYEBU_APPLE_PRIVATE_KEY`, client secret, authorization code, Apple 토큰은 로그·예외 메시지·콘솔에 남기지 않는다.
- 앱 문구: `APPLE_REAUTH_FAILED` → "Apple 확인이 끝나지 않았어요. 다시 시도해 주세요." 설정 화면 공급자 표시 `APPLE` → "Apple로 로그인됨".
- 개발용 경로: `ok:<id>`는 로그인 credential과 탈퇴 코드 모두에서 가짜로 통과한다(`bootTestRun`·테스트 설정만).
- 앱 필수 검사 `npm run lint`, `npm run typecheck`, `npm test`. 백엔드 `./gradlew test`(Docker 필요).

## Review Focus

1. **탈퇴 직전 세션 만료(401 → 갱신 → 재전송):** 액세스 토큰이 만료된 채 Apple 탈퇴를 하면 앱이 갱신 후 같은 본문을 다시 보낸다. 첫 요청은 401에서 끝났으므로 코드는 아직 쓰이지 않았고, 재전송이 정상 처리돼야 한다. → Task 7의 `api-client-test` 케이스.
2. **Apple 장애로 철회 실패:** 계정·지출이 그대로 남고 사용자는 로그인 상태로 에러 문구를 본다. → Task 3 `withdrawalKeepsAccountWhenAppleUnavailable`, Task 7 설정 화면 케이스.
3. **카카오·구글 사용자가 본문 없이(또는 엉뚱한 본문으로) 탈퇴:** 지금과 똑같이 204. → Task 3 `nonAppleWithdrawalIgnoresBody`.
4. **재인증 시트에서 취소:** 탈퇴 API를 부르지 않고 에러 문구도 없다. 버튼은 다시 누를 수 있다. → Task 7.
5. **Apple 사용자가 이미 탈퇴된 뒤 다시 DELETE(중복 탭·재시도):** 사용자 행이 없으면 Apple을 부르지 않고 기존처럼 204. → Task 3 `withdrawingAlreadyWithdrawnAppleUserSkipsApple`.

---

## 백엔드 (`~/Desktop/petgyebu_backend_renewal`)

### Task 1: Apple identity token 검증과 `APPLE` 공급자

**Files:**
- Create: `src/main/java/.../auth/JwksIdTokenVerifier.java` (기존 `GoogleIdTokenVerifier`의 본문을 옮겨 공급자 이름·issuer 집합·클라이언트 ID를 인자로 받게 일반화)
- Delete: `src/main/java/.../auth/GoogleIdTokenVerifier.java` (구글은 `JwksIdTokenVerifier` 인스턴스가 된다)
- Modify: `auth/Provider.java`, `auth/SocialLoginProperties.java`, `auth/SocialLoginConfig.java`, `auth/ProviderSocialIdentityVerifier.java`, `src/main/resources/application.yaml`
- Test: `GoogleIdTokenVerifierTests.java` → `JwksIdTokenVerifierTests.java`로 이름 변경 후 Apple 케이스 추가, `SocialLoginPropertiesTests.java`, `ProviderSocialIdentityVerifierTests.java`, `SocialLoginApiTests.java`

**Interfaces:**
- Produces:
  - `enum Provider { KAKAO, GOOGLE, APPLE }`
  - `class JwksIdTokenVerifier { JwksIdTokenVerifier(String providerName, URI jwkSetUri, Set<String> issuers, List<String> clientIds, Clock clock, Duration connectTimeout, Duration readTimeout); String verify(String idToken); }` — 클라이언트 ID가 비면 503, 토큰 문제 401, JWKS 조회 실패 503(현재 구글 동작 그대로). 로그 문구의 "Google"은 `providerName`으로 바뀐다.
  - `SocialLoginProperties.Apple(String clientId, URI jwkSetUri, URI baseUrl, String teamId, String keyId, String privateKey)` — 모두 strip, null은 `""`. 기본값 `jwkSetUri = https://appleid.apple.com/auth/keys`, `baseUrl = https://appleid.apple.com`. `toString()`은 `privateKey`를 빼고 출력한다.
  - `application.yaml`: `petgyebu.social.apple.client-id: ${PETGYEBU_APPLE_CLIENT_ID:}`, `team-id: ${PETGYEBU_APPLE_TEAM_ID:}`, `key-id: ${PETGYEBU_APPLE_KEY_ID:}`, `private-key: ${PETGYEBU_APPLE_PRIVATE_KEY:}`
  - `SocialLoginConfig`에 `@Bean JwksIdTokenVerifier appleIdTokenVerifier(...)`(issuer `https://appleid.apple.com`, clientIds = `List.of(clientId)` 또는 비면 빈 목록). `ProviderSocialIdentityVerifier` 생성자에 Apple 검증기를 추가하고 `case APPLE -> apple.verify(credential)`.
  - 스펙의 `client-ids`(복수)는 단수 `client-id`로 정한다(내 결정: Apple 네이티브 로그인의 aud는 번들 ID 하나이고, 토큰 교환의 `client_id`에도 같은 값 하나가 필요하다).

- [ ] **Step 1: 테스트 이름 변경과 Apple 실패 테스트 작성** — `JwksIdTokenVerifierTests`에 Apple 인스턴스용 케이스 추가: `appleTokenWithAppleIssuerAndBundleAudienceReturnsSub`(sub `"001234.abcd"`), `appleTokenWithGoogleIssuerIsRejected`(401 `SOCIAL_LOGIN_FAILED`), `appleTokenForOtherAudienceIsRejected`, `appleWithoutClientIdIsUnavailable`(503). `SocialLoginApiTests`에 `loginAcceptsAppleProviderCaseInsensitive`(`/auth/login/APPLE`, 가짜 검증기 `ok:a1` → 200, `/users/me`의 `provider`가 `"APPLE"`). `SocialLoginPropertiesTests`에 Apple 기본값·strip·`toString`에 private key가 없는 케이스.
- [ ] **Step 2: 실패 확인** — `./gradlew test --tests '*JwksIdTokenVerifierTests' --tests '*SocialLogin*' --tests '*ProviderSocialIdentityVerifierTests'` → 컴파일 실패 또는 FAIL.
- [ ] **Step 3: 구현** — 위 Interfaces대로. 구글 동작(issuer 두 개, 키 교체 재조회, 레이트 리밋 시 401)은 바꾸지 않는다.
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, 이어서 `./gradlew test` 전체 PASS.
- [ ] **Step 5: 커밋** — `feat: verify Apple identity tokens for sign-in (F-M01)`

### Task 2: Apple 토큰 교환·철회 클라이언트

**Files:**
- Create: `auth/AppleClientSecret.java`, `auth/AppleAccountRevoker.java`(인터페이스), `auth/AppleTokenRevoker.java`(운영 구현), `common/ApiException.java`에 `appleReauthFailed()` 추가
- Modify: `auth/SocialLoginConfig.java`(빈 등록), `src/test/java/.../auth/FakeProviderServer.java`(경로별 응답과 마지막 요청 본문 기록)
- Test: `AppleClientSecretTests.java`, `AppleTokenRevokerTests.java`

**Interfaces:**
- Consumes: Task 1의 `JwksIdTokenVerifier`(Apple 인스턴스), `SocialLoginProperties.Apple`
- Produces:
  - `public interface AppleAccountRevoker { void revoke(String authorizationCode, String expectedSub); }` — 성공하면 정상 반환. 실패는 `ApiException.appleReauthFailed()`(400 `APPLE_REAUTH_FAILED`, 메시지 "Apple 재인증을 확인할 수 없습니다.") 또는 `ApiException.socialLoginUnavailable()`.
  - `final class AppleClientSecret { AppleClientSecret(String teamId, String clientId, String keyId, String privateKeyPem, Clock clock); boolean configured(); String create(); }` — `configured()`는 네 값이 모두 있을 때 참. PEM 파싱 실패는 생성 시 `IllegalArgumentException`(메시지에 키 내용 없음).
  - `AppleTokenRevoker(URI baseUrl, String clientId, AppleClientSecret secret, JwksIdTokenVerifier appleVerifier, Duration connectTimeout, Duration readTimeout) implements AppleAccountRevoker`
  - `SocialLoginConfig`의 `@Bean AppleAccountRevoker appleAccountRevoker(...)`

동작(`revoke`):
1. `!secret.configured()` → 503.
2. `POST /auth/token` 폼: `client_id`, `client_secret`, `code`, `grant_type=authorization_code`. 응답 400이고 본문 `error`가 `invalid_grant`면 400 `APPLE_REAUTH_FAILED`. 그 밖의 4xx·5xx·연결 오류·`refresh_token`·`id_token` 누락 → 503.
3. `appleVerifier.verify(id_token)`이 401을 던지면 `APPLE_REAUTH_FAILED`로 바꾼다(503은 그대로). 결과 `sub` ≠ `expectedSub` → `APPLE_REAUTH_FAILED`.
4. `POST /auth/revoke` 폼: `client_id`, `client_secret`, `token`=refresh_token, `token_type_hint=refresh_token`. 200이 아니면 503.
- 로그는 상태 코드와 예외 클래스 이름만 남긴다.

- [ ] **Step 1: 실패 테스트 작성**
  - `AppleClientSecretTests`: 테스트용 EC P-256 키로 만든 JWT의 헤더 `alg=ES256`, `kid`, 클레임 `iss`/`sub`/`aud`=`https://appleid.apple.com`, `exp - iat == 300`, 공개키로 서명 검증. 값 하나라도 비면 `configured()`가 false.
  - `AppleTokenRevokerTests`(가짜 서버 + 테스트 RSA 키로 서명한 id_token, 가짜 서버가 JWKS도 제공):
    - `revokesRefreshTokenAfterExchangingCodeForMatchingSub` — `/auth/token`에 `code=c1` 전달, `/auth/revoke`에 `token=r1&token_type_hint=refresh_token` 전달
    - `invalidGrantIsReauthFailed` — `/auth/revoke` 호출 0회
    - `subMismatchIsReauthFailedAndDoesNotRevoke`
    - `badIdTokenIsReauthFailed`
    - `appleServerErrorOnTokenIsUnavailable`, `revokeFailureIsUnavailable`, `timeoutIsUnavailable`
    - `missingKeyConfigIsUnavailableWithoutCallingApple`
- [ ] **Step 2: 실패 확인** — `./gradlew test --tests '*Apple*'` → FAIL.
- [ ] **Step 3: 구현** — 위 Interfaces와 동작대로. HTTP는 `KakaoTokenVerifier`처럼 `RestClient` + `SimpleClientHttpRequestFactory`(같은 타임아웃 상수), ES256 서명은 Nimbus `ECDSASigner`.
- [ ] **Step 4: 통과 확인** — `./gradlew test --tests '*Apple*'` PASS.
- [ ] **Step 5: 커밋** — `feat: exchange and revoke Apple tokens with a per-request client secret (F-M01)`

### Task 3: `DELETE /users/me`에 Apple 재인증 코드 받기

**Files:**
- Create: `user/WithdrawRequest.java` — `record WithdrawRequest(String appleAuthorizationCode)`
- Modify: `user/UserController.java`(`@RequestBody(required = false) WithdrawRequest`), `user/UserService.java`(`withdraw(long userId, String appleAuthorizationCode)`), `src/test/java/.../support/TestAuthConfig.java`(가짜 `AppleAccountRevoker` `@Primary`), `src/test/java/.../LocalDevApplication.java`(같은 가짜)
- Test: `user/UserApiTests.java`

**Interfaces:**
- Consumes: Task 2의 `AppleAccountRevoker`, `ApiException.appleReauthFailed()`
- Produces: `UserService.withdraw(long userId, String appleAuthorizationCode)`
  1. 사용자 행이 없으면 바로 반환(지금처럼 204, Apple 호출 없음).
  2. `provider == "APPLE"`이면 코드가 null·공백 → `invalidRequest("appleAuthorizationCode", ...)`, 4,096자 초과도 같은 400. 그다음 트랜잭션 밖에서 `revoker.revoke(code, user.providerUserId())`.
  3. 기존 삭제 트랜잭션·FK 재시도 로직 그대로.
- 가짜 revoker 규칙(테스트·`bootTestRun` 공통): 코드 `ok:<sub>`이고 `<sub>`가 기대값과 같으면 성공, `unavailable`이면 503, 그 밖에는 `APPLE_REAUTH_FAILED`. 테스트용은 호출 횟수를 셀 수 있게 한다.

- [ ] **Step 1: 실패 테스트 작성**(`UserApiTests`, Apple 사용자는 `/auth/login/apple` + `ok:a1`로 만든다)
  - `appleWithdrawalWithMatchingCodeDeletesAccount` — 본문 `{"appleAuthorizationCode":"ok:a1"}` → 204, 지출·예산·사용자 행 0, 남은 토큰 401
  - `appleWithdrawalWithoutCodeIsInvalidRequest` — 본문 없음 → 400 `INVALID_REQUEST`, `fields[0].field == "appleAuthorizationCode"`, 행 유지
  - `appleWithdrawalWithOtherAppleIdIsReauthFailed` — `ok:someone-else` → 400 `APPLE_REAUTH_FAILED`, 행 유지, 토큰 유효(`/users/me` 200)
  - `withdrawalKeepsAccountWhenAppleUnavailable` — `unavailable` → 503 `SOCIAL_LOGIN_UNAVAILABLE`, 행 유지
  - `nonAppleWithdrawalIgnoresBody` — 카카오 사용자, 본문 `{"appleAuthorizationCode":"garbage"}` → 204, revoker 호출 0회
  - `withdrawingAlreadyWithdrawnAppleUserSkipsApple` — 같은 사용자 두 번째 DELETE(서비스 직접 호출 또는 행 삭제 후) → 예외 없음, revoker 호출 1회
  - 기존 탈퇴 테스트는 `withdraw(userId, null)`로 바뀐 시그니처에 맞춘다.
- [ ] **Step 2: 실패 확인** — `./gradlew test --tests '*UserApiTests'` → FAIL.
- [ ] **Step 3: 구현** — 위 Interfaces대로.
- [ ] **Step 4: 통과 확인** — `./gradlew test` 전체 PASS.
- [ ] **Step 5: 커밋** — `feat: require Apple reauthorization and revoke Apple tokens before account deletion (F-M01)`

### Task 4: 백엔드 문서·배포 설정, PR

**Files:**
- Modify: `docs/00-renewal-development-guide.md`(로그인 공급자·Apple 검증·탈퇴 본문·오류 코드 줄 147, 173 부근), `docs/11-deploy-runbook.md`(Apple 값 4개와 Secret Manager 등록 절차, 실제 Apple 확인 체크리스트), `docs/10-task-backlog.md`(해당 항목이 있으면), `.github/workflows/deploy.yml`(`env_vars`에 `PETGYEBU_APPLE_CLIENT_ID=${{ vars.PETGYEBU_APPLE_CLIENT_ID }}`만 추가)
- 팀 ID·키 ID·개인 키는 Apple Developer 승인 뒤 별도 작업에서 넣는다. 존재하지 않는 Secret을 `secrets:`에 참조하면 배포가 실패하므로 이번 PR에서는 추가하지 않는다.

- [ ] **Step 1:** 문서 갱신. `api-spec`과 같은 문구로 `DELETE /users/me` 본문·오류를 적는다.
- [ ] **Step 2:** `./gradlew test` PASS 확인. `./gradlew bootTestRun`을 띄우고 `curl`로 `/auth/login/apple`(`ok:dev-a1`) → `DELETE /users/me` 본문 없음 400, `ok:dev-a1` 204 확인.
- [ ] **Step 3:** 커밋 `docs: document Sign in with Apple login and withdrawal (F-M01)`, push, `develop` 대상 PR. 본문에 기능 ID, 바뀐 API, 실행한 검사, "실제 Apple 확인 미실행(Developer Program 승인 대기)"을 적는다.
- [ ] **Step 4:** GitHub 변수 `PETGYEBU_APPLE_CLIENT_ID=com.altair.petgyebu`를 production 환경에 추가(사용자 확인 후). CI 통과 → squash merge. 운영 배포는 기존 출시 절차(태그)를 따르며, 이때 #66(min-instances)이 포함됐는지 확인한다. 배포 시점은 사용자와 정한다.

## 앱 (`~/Desktop/petgyebu_app`)

### Task 5: Apple credential과 공급자 타입

**Files:**
- Modify: `package.json`(`npx expo install expo-apple-authentication`), `app.json`(`ios.usesAppleSignIn: true`, 플러그인 `"expo-apple-authentication"`), `src/api/types.ts`, `src/session/social-credential.ts`, `src/session/session-provider.tsx`(`toProvider`)
- Test: `__tests__/social-credential-test.ts`, `__tests__/session-provider-test.tsx`

**Interfaces:**
- Produces:
  - `type Provider = 'kakao' | 'google' | 'apple'`, `Me.provider: 'KAKAO' | 'GOOGLE' | 'APPLE'`
  - `toProvider('APPLE') === 'apple'`(KAKAO·GOOGLE도 명시 매핑)
  - `getSocialCredential('apple')` → `signInAsync({ requestedScopes: [] })`의 `identityToken`. 개발 경로(`isDev && devId`)는 `ok:<devId>`.
  - `export async function getAppleReauthCode(isDev = __DEV__, devId = devLoginId): Promise<string>` — 개발 경로 `ok:<devId>`, 아니면 `signInAsync({ requestedScopes: [] })`의 `authorizationCode`. 취소(`code === 'ERR_REQUEST_CANCELED'`)는 `SocialLoginCancelledError`, 값이 비면 `SocialLoginUnavailableError('apple')`.
  - `export function isAppleSignInSupported(os = Platform.OS): Promise<boolean>` — `os !== 'ios'`면 false, 아니면 `isAvailableAsync()`.
  - `signOutSocial('apple')`, `unlinkSocial('apple')`은 아무것도 하지 않는다.
- 설치 전 SDK 58 문서(https://docs.expo.dev/versions/v58.0.0/sdk/apple-authentication/)로 함수·에러 코드 이름을 확인한다. 다르면 문서를 따른다.

- [ ] **Step 1: 실패 테스트 작성**(`expo-apple-authentication`은 jest mock)
  - `appleCredentialIsIdentityTokenWithNoScopes` — `signInAsync`가 `{ requestedScopes: [] }`로 불리고 `identityToken` 반환
  - `appleCancelIsSilent` — `ERR_REQUEST_CANCELED` → `SocialLoginCancelledError`
  - `appleWithoutIdentityTokenIsUnavailable`
  - `appleReauthReturnsAuthorizationCode`, `appleReauthDevPathSkipsSheet`(`ok:dev-1`, `signInAsync` 0회), `appleReauthCancelIsCancelledError`
  - `appleNotSupportedOnAndroid` — `isAppleSignInSupported('android')` false, `isAvailableAsync` 0회
  - `appleSignOutAndUnlinkAreNoOps`
  - session-provider: `toProvider` 매핑으로 Apple 로그아웃 시 카카오·구글 SDK를 부르지 않음
- [ ] **Step 2: 실패 확인** — `npm test -- social-credential session-provider` FAIL.
- [ ] **Step 3: 구현.**
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, `npm run typecheck` PASS.
- [ ] **Step 5: 커밋** — `feat: get Apple identity tokens and reauthorization codes on iOS (F-M01)`

### Task 6: 로그인 화면의 Apple 버튼

**Files:**
- Create: `src/components/apple-sign-in-button.tsx`
- Modify: `src/app/sign-in.tsx`
- Test: `__tests__/sign-in-screen-test.tsx`

**Interfaces:**
- Consumes: Task 5의 `isAppleSignInSupported`, `Provider`의 `'apple'`
- Produces: `AppleSignInButton({ onPress, loading, disabled }: { onPress: () => void; loading: boolean; disabled: boolean })` — `AppleAuthenticationButton`(type SIGN_IN, style BLACK, cornerRadius 16, 높이 56 = `SocialLoginButton.minHeight`). `loading`이면 같은 크기의 검은 버튼 자리에 흰 `ActivityIndicator`, `disabled`면 opacity 0.4이고 누르기 무시.
- 로그인 화면: 마운트 시 `isAppleSignInSupported()` 결과를 상태에 두고, 참이면 "함께할 펫을 만나보세요" 바로 아래, 카카오 위에 `AppleSignInButton`을 그린다. 누르면 `handlePress('apple')`(취소·에러 처리는 기존과 같다).

- [ ] **Step 1: 실패 테스트 작성** — `showsAppleButtonFirstWhenSupported`(버튼 순서 Apple → 카카오 → Google), `hidesAppleButtonWhenUnsupported`, `appleButtonSignsInWithApple`(`signIn('apple')`), `appleCancelShowsNoError`, `otherButtonsDisabledWhileApplePending`.
- [ ] **Step 2: 실패 확인** — `npm test -- sign-in-screen` FAIL.
- [ ] **Step 3: 구현.**
- [ ] **Step 4: 통과 확인** — PASS, `npm run lint` PASS.
- [ ] **Step 5: 커밋** — `feat: show the Sign in with Apple button first on iOS (F-M01)`

### Task 7: Apple 계정 탈퇴

**Files:**
- Modify: `src/api/client.ts`(`deleteMe(appleAuthorizationCode?: string)`), `src/session/session-provider.tsx`(`deleteAccount`), `src/app/settings/index.tsx`(공급자 표시), `src/lib/error-message.ts`
- Test: `__tests__/api-client-test.ts`, `__tests__/session-provider-test.tsx`, `__tests__/settings-screen-test.tsx`, `__tests__/error-message-test.ts`

**Interfaces:**
- Consumes: Task 5의 `getAppleReauthCode`
- Produces:
  - `api.deleteMe(appleAuthorizationCode?: string)` — 값이 있으면 본문 `{ appleAuthorizationCode }`, 없으면 지금처럼 본문 없음.
  - `deleteAccount('APPLE')`: 먼저 `getAppleReauthCode()`. `SocialLoginCancelledError`면 그대로 던진다(API 호출 없음). 그다음 `api.deleteMe(code)`. 401 처리·`unlinkSocial` 호출 흐름은 지금과 같다.
  - 설정 화면: `PROVIDER_LABELS.APPLE = 'Apple로 로그인됨'`. `handleDelete`에서 `SocialLoginCancelledError`는 에러 문구 없이 `busy`만 해제.
  - `errorMessage`: `APPLE_REAUTH_FAILED` → "Apple 확인이 끝나지 않았어요. 다시 시도해 주세요."

- [ ] **Step 1: 실패 테스트 작성**
  - api-client: `deleteMeSendsAppleCodeInBody`, `deleteMeWithoutCodeSendsNoBody`, `deleteMeRetriesWithSameBodyAfterRefresh`(첫 응답 401 → 갱신 → 같은 본문 재전송 → 204; Review Focus 1)
  - session-provider: `appleDeleteSendsReauthCode`, `appleDeleteCancelDoesNotCallApi`, `kakaoDeleteDoesNotReauth`, `appleReauthFailedKeepsSession`(400 `APPLE_REAUTH_FAILED` → 에러를 던지고 상태는 signedIn)
  - settings: `showsAppleProviderLabel`, `appleReauthCancelShowsNoErrorAndReenablesDelete`, `appleUnavailableShowsLoginUnavailableMessage`(503 → 기존 LOGIN_UNAVAILABLE 문구, 화면 유지; Review Focus 2)
  - error-message: `appleReauthFailedMessage`
- [ ] **Step 2: 실패 확인** — `npm test -- api-client session-provider settings-screen error-message` FAIL.
- [ ] **Step 3: 구현.**
- [ ] **Step 4: 통과 확인** — `npm run lint && npm run typecheck && npm test` 모두 PASS.
- [ ] **Step 5: 커밋** — `feat: reauthorize with Apple before deleting an Apple account (F-M01)`

### Task 8: 개발 빌드, Maestro, 문서, PR

**Files:**
- Create: `.maestro/onboarding/apple-first-login.yaml`, `.maestro/settings/apple-delete-account.yaml`
- Modify: `docs/api-spec.md`(provider 목록, Apple credential, `/users/me` provider 값, `DELETE /users/me` 본문·오류), `docs/02-requirements-features.md` F-M01(로그인·탈퇴 줄), `README.md`(새 흐름, 필요하면 개발 빌드 재생성 안내)

- [ ] **Step 1:** `npx expo prebuild --platform ios --clean` 후 `npx expo run:ios`로 새 개발 빌드를 시뮬레이터(iPhone 18 Pro, `50D6091C-…`)에 설치. 빌드가 Apple 로그인 entitlement 서명 때문에 실패하면 멈추고 사용자에게 보고한다(유료 계정 승인 전 제약일 수 있음).
- [ ] **Step 2:** 백엔드는 Task 1–3이 들어간 `develop`(또는 기능 브랜치)으로 `bootTestRun`. 새 계정 ID로 `.env.local`의 `EXPO_PUBLIC_DEV_LOGIN_ID`를 바꾸고(사용자 확인 후) Metro 재시작.
- [ ] **Step 3: Maestro 흐름 작성·실행**
  - `apple-first-login`: Apple 버튼(시뮬레이터 en-US 라벨 "Sign in with Apple"; 실제 라벨은 실행해서 확인) → "함께할 펫을 골라 주세요" → 펫 → 예산 → 홈 → 설정에 "Apple로 로그인됨"
  - `apple-delete-account`: 위 계정으로 설정 → 회원 탈퇴 → 탈퇴 → 로그인 화면(Apple 버튼 보임). `users` 테이블에서 해당 `provider_user_id`의 APPLE 행이 사라졌는지 SQL로 확인
  - 회귀: `onboarding/first-login`, `settings/logout`, `settings/delete-account`(카카오 경로)
- [ ] **Step 4:** 문서 갱신. `.env.local`을 `qa-cat-1`로 되돌린다.
- [ ] **Step 5:** `npm run lint && npm run typecheck && npm test` PASS 확인 후 커밋 `docs: document Sign in with Apple in the API spec and F-M01 (F-M01)`.
- [ ] **Step 6:** 백엔드 PR이 병합된 뒤 push하고 `develop` 대상 PR을 만든다. 본문에 기능 ID, 사용한 API, 확인한 기기(iOS 시뮬레이터만), 실행한 검사와 Maestro 결과, 백엔드 PR 링크, "Android 미확인(버튼 숨김만 Jest로 확인)", "실제 Apple 로그인·철회 미실행: Developer Program 승인 뒤 다음 출시 PR 전에 실행"을 적는다. CI 통과 후 squash merge.

## 승인 뒤 별도 작업 (이번 계획 밖, 출시 PR 전 필수)

1. Apple Developer에서 App ID `com.altair.petgyebu`에 Sign in with Apple 켜기, SIWA 키(.p8) 만들기
2. Secret Manager에 `PETGYEBU_APPLE_PRIVATE_KEY`(서울 단일 복제), GitHub production 변수에 팀 ID·키 ID, `deploy.yml`의 `env_vars`·`secrets`에 추가하는 백엔드 PR
3. 서명된 빌드로 실제 Apple 로그인 → 탈퇴 → iPhone 설정의 "Apple로 로그인" 목록에서 펫계부가 사라졌는지 확인
4. 개인정보처리방침에 Apple 반영
