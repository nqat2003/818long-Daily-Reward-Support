const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createCredentialsFromSources,
  extractUserIdFromToken,
  extractUserIdFromUserInfoJson,
  resolveSigninDateNo,
  selectBestCookie,
  runClaimSequence,
} = require("../extension/apiClient.js");

test("runs sign-in reward calls in order using signDay plus one as dateNo", async () => {
  const calls = [];
  const fetchJson = async (endpoint, body) => {
    calls.push({ endpoint, body });

    if (endpoint === "/webapi/signIn/getSignInList") {
      return {
        state: 200,
        message: "SUCCESS",
        data: {
          signDay: 3,
          signInDateList: [
            { dateNo: 4, prizeName: "Day 4 reward", prizeNum: 2, status: 0 },
          ],
        },
      };
    }

    if (endpoint === "/webapi/signIn/doSignin") {
      return { state: 200, message: "SUCCESS" };
    }

    if (endpoint === "/webapi/task/getTaskPrize") {
      return { state: 200, message: "SUCCESS", data: { prizeName: "Task reward" } };
    }

    throw new Error(`Unexpected endpoint ${endpoint}`);
  };

  const result = await runClaimSequence({
    userId: "450032",
    fetchJson,
  });

  assert.deepEqual(calls, [
    {
      endpoint: "/webapi/signIn/getSignInList",
      body: { activityName: "signin", userId: "450032", platForm: "web" },
    },
    {
      endpoint: "/webapi/signIn/doSignin",
      body: { dateNo: 4, userId: "450032", platForm: "web", signInType: 2 },
    },
    {
      endpoint: "/webapi/task/getTaskPrize",
      body: { taskId: 1, platForm: "web", userId: "450032" },
    },
  ]);

  assert.equal(result.dateNo, 4);
  assert.equal(result.steps.length, 3);
  assert.equal(result.steps[0].reward.prizeName, "Day 4 reward");
});

test("stops before getTaskPrize when doSignin is not successful", async () => {
  const calls = [];
  const fetchJson = async (endpoint, body) => {
    calls.push({ endpoint, body });

    if (endpoint === "/webapi/signIn/getSignInList") {
      return { state: 200, message: "SUCCESS", data: { signDay: 4 } };
    }

    return { state: 500, message: "Already claimed" };
  };

  await assert.rejects(
    () => runClaimSequence({ userId: "450032", fetchJson }),
    /doSignin failed: Already claimed/
  );

  assert.equal(calls.length, 2);
  assert.equal(calls[1].endpoint, "/webapi/signIn/doSignin");
});

test("extracts userId from a JWT payload", () => {
  const payload = Buffer.from(JSON.stringify({ userId: 450032, username: "deviluke6" })).toString("base64url");
  const token = `header.${payload}.signature`;

  assert.equal(extractUserIdFromToken(token), "450032");
});

test("extracts userId from localStorage userInfo JSON", () => {
  const userInfo = JSON.stringify({
    username: "Klaudia",
    userId: 478817,
  });

  assert.equal(extractUserIdFromUserInfoJson(userInfo), "478817");
});

test("builds credentials using userId only from localStorage userInfo", () => {
  const tokenPayload = Buffer.from(JSON.stringify({ userId: 215041, username: "old" })).toString("base64url");
  const credentials = createCredentialsFromSources({
    cookies: {
      JSESSIONID: { value: "session" },
      cwsl_token: { value: `header.${tokenPayload}.signature` },
      cwsl_userId: { value: "215041" },
    },
    localStorageItems: {
      userInfo: JSON.stringify({ username: "Klaudia", userId: 478817 }),
      token: "real-local-token",
    },
  });

  assert.equal(credentials.sessionId, "session");
  assert.equal(credentials.userId, "478817");
});

test("builds credentials using token directly from the selected cwsl_token cookie", () => {
  const cookieToken = "cookie-token";
  const credentials = createCredentialsFromSources({
    cookies: {
      JSESSIONID: { value: "session" },
      cwsl_token: { value: cookieToken },
    },
    localStorageItems: {
      userInfo: JSON.stringify({ username: "Klaudia", userId: 478817 }),
      cwsl_token: "local-storage-token",
    },
  });

  assert.equal(credentials.token, cookieToken);
});

test("selects the API host cookie when exact URL lookup misses JSESSIONID", () => {
  const cookie = selectBestCookie(
    [
      { name: "JSESSIONID", value: "site-session", domain: "mf.818long.com", path: "/" },
      { name: "JSESSIONID", value: "api-session", domain: "mfapi.818long.com", path: "/webapi" },
    ],
    ["mfapi.818long.com", "mf.818long.com"]
  );

  assert.equal(cookie.value, "api-session");
});

test("resolves dateNo as signDay plus one when signDay is zero", () => {
  const dateNo = resolveSigninDateNo({
    data: {
      signDay: 0,
      curYear: 2026,
      todayDate: "04.29",
      signInDateList: [
        { dateNo: 28, date: "2026-04-28", status: 2 },
        { dateNo: 29, date: "2026-04-29", status: 0 },
        { dateNo: 30, date: "2026-04-30", status: 0 },
      ],
    },
  });

  assert.equal(dateNo, 1);
});

test("getCaptcha fetches blob and returns base64 data URL", async () => {
    // Mock FileReader for Node environment
    global.FileReader = class FileReader {
        readAsDataURL(blob) {
            blob.arrayBuffer().then((buffer) => {
                const base64 = Buffer.from(buffer).toString("base64");
                this.result = `data:${blob.type};base64,${base64}`;
                if (this.onloadend) this.onloadend();
            });
        }
    };

    const { getCaptcha } = require("../extension/apiClient.js");

    const mockBlob = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" });
    const fetchImpl = async () => ({
        ok: true,
        blob: async () => mockBlob,
    });

    const dataUrl = await getCaptcha(fetchImpl);
    assert.ok(dataUrl.startsWith("data:image/png;base64,"));
});

test("doLogin returns userId and token on success", async () => {
  const { doLogin } = require("../extension/apiClient.js");

  const fetchImpl = async () => ({
    ok: true,
    text: async () => JSON.stringify({
      state: 200,
      message: "登录成功",
      data: {
        userId: 478817,
        username: "Klaudia",
        token: "eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.test",
      },
    }),
  });

  const result = await doLogin("klaudia", "secret", "0536", fetchImpl);
  assert.equal(result.userId, "478817");
  assert.equal(result.username, "Klaudia");
  assert.equal(result.token, "eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.test");
});

test("doLogin throws on expired captcha", async () => {
  const { doLogin } = require("../extension/apiClient.js");

  const fetchImpl = async () => ({
    ok: true,
    text: async () => JSON.stringify({
      state: 100002,
      message: "验证码已失效，请重新输入",
      data: null,
    }),
  });

  await assert.rejects(
    () => doLogin("klaudia", "secret", "0536", fetchImpl),
    /doLogin failed: 验证码已失效，请重新输入/
  );
});
