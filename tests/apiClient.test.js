const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createCredentialsFromSources,
  extractUserIdFromToken,
  extractUserIdFromUserInfoJson,
  isFullPrizeEligible,
  resolveMonthFromSignInData,
  resolveSigninDateNo,
  selectBestCookie,
  runClaimSequence,
} = require("../extension/apiClient.js");

const nowDate = new Date();
const nowMonth = `${nowDate.getFullYear()}${String(nowDate.getMonth() + 1).padStart(2, "0")}`;
const nowShanghaiDate = nowDate.toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" });
const nowShanghaiParts = nowShanghaiDate.split("-");
const nowDiceActivity = `${nowShanghaiParts[0]}${nowShanghaiParts[1]}${nowShanghaiParts[2]}_dice_activity`;

function diceMock(fetchJson) {
  const orig = fetchJson;
  return async (endpoint, body) => {
    if (endpoint === "/webapi/DiceAct/getDailyTask") {
      return { state: 200, message: "SUCCESS", data: null };
    }
    if (endpoint === "/webapi/DiceAct/getActivityInfo") {
      return { state: 200, message: "SUCCESS", data: { diceCount: 1 } };
    }
    if (endpoint === "/webapi/DiceAct/startGame") {
      return { state: 200, message: "SUCCESS", data: { diceResult: 3, rewardName: "源土", remainingDiceCount: 0 } };
    }
    return orig(endpoint, body);
  };
}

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
          totalDay: 30,
          fullPrizeStatus: 1,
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

    if (endpoint === "/webapi/signIn/getfullPrize") {
      return { state: 100024, message: "Already claimed" };
    }

    if (endpoint === "/webapi/DiceAct/getDailyTask") {
      return { state: 200, message: "SUCCESS", data: null };
    }

    if (endpoint === "/webapi/DiceAct/getActivityInfo") {
      return { state: 200, message: "SUCCESS", data: { diceCount: 1 } };
    }

    if (endpoint === "/webapi/DiceAct/startGame") {
      return { state: 200, message: "SUCCESS", data: { diceResult: 3, rewardName: "源土", remainingDiceCount: 0 } };
    }

    throw new Error(`Unexpected endpoint ${endpoint}`);
  };

  const result = await runClaimSequence({
    userId: "450032",
    fetchJson,
  });

  assert.equal(result.dateNo, 4);
  assert.equal(result.fullPrizeClaimed, false);
  assert.equal(result.diceDailyTask1Claimed, true);
  assert.equal(result.diceDailyTask2Claimed, true);
  assert.equal(result.diceGameRolls, 1);

  const diceTaskCalls = calls.filter((c) => c.endpoint === "/webapi/DiceAct/getDailyTask");
  assert.equal(diceTaskCalls.length, 2);
  assert.equal(diceTaskCalls[0].body.taskId, 1);
  assert.equal(diceTaskCalls[1].body.taskId, 2);

  const activityInfoCalls = calls.filter((c) => c.endpoint === "/webapi/DiceAct/getActivityInfo");
  assert.equal(activityInfoCalls.length, 1);

  const startGameCalls = calls.filter((c) => c.endpoint === "/webapi/DiceAct/startGame");
  assert.equal(startGameCalls.length, 1);
});

test("stops when getTaskPrize fails with a real error", async () => {
  const calls = [];
  const fetchJson = async (endpoint, body) => {
    calls.push({ endpoint, body });

    if (endpoint === "/webapi/signIn/getSignInList") {
      return { state: 200, message: "SUCCESS", data: { signDay: 4, totalDay: 30, fullPrizeStatus: 0 } };
    }

    if (endpoint === "/webapi/signIn/doSignin") {
      return { state: 200, message: "SUCCESS" };
    }

    return { state: 400, message: "Invalid request" };
  };

  await assert.rejects(
    () => runClaimSequence({ userId: "450032", fetchJson }),
    /getTaskPrize failed: Invalid request/
  );

  assert.equal(calls.length, 3);
  assert.equal(calls[2].endpoint, "/webapi/task/getTaskPrize");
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

test("isFullPrizeEligible returns true when signDay meets totalDay and status is 0", () => {
  assert.equal(
    isFullPrizeEligible({
      state: 200,
      data: { signDay: 30, totalDay: 30, fullPrizeStatus: 0 },
    }),
    true
  );
});

test("isFullPrizeEligible returns false when signDay is less than totalDay", () => {
  assert.equal(
    isFullPrizeEligible({
      state: 200,
      data: { signDay: 29, totalDay: 30, fullPrizeStatus: 0 },
    }),
    false
  );
});

test("isFullPrizeEligible returns false when fullPrizeStatus is not 0", () => {
  assert.equal(
    isFullPrizeEligible({
      state: 200,
      data: { signDay: 30, totalDay: 30, fullPrizeStatus: 1 },
    }),
    false
  );
});

test("resolveMonthFromSignInData derives month from curYear and todayDate", () => {
  assert.equal(
    resolveMonthFromSignInData({
      data: { curYear: 2026, todayDate: "04.29" },
    }),
    "202604"
  );
});

test("resolveMonthFromSignInData falls back to current date when fields are missing", () => {
  const result = resolveMonthFromSignInData({ data: {} });
  assert.ok(/^\d{6}$/.test(result));
});

function makeDiceMock(baseFetchJson, opts = {}) {
  const diceCount = opts.diceCount !== undefined ? opts.diceCount : 1;
  const diceTask1State = opts.diceTask1State || 200;
  const diceTask2State = opts.diceTask2State || 200;

  return async (endpoint, body) => {
    if (endpoint === "/webapi/DiceAct/getDailyTask") {
      if (body.taskId === 1) {
        return { state: diceTask1State, message: diceTask1State === 200 ? "SUCCESS" : "Error", data: null };
      }
      if (body.taskId === 2) {
        return { state: diceTask2State, message: diceTask2State === 200 ? "SUCCESS" : "Error", data: null };
      }
    }
    if (endpoint === "/webapi/DiceAct/getActivityInfo") {
      return { state: 200, message: "SUCCESS", data: { diceCount } };
    }
    if (endpoint === "/webapi/DiceAct/startGame") {
      return { state: 200, message: "SUCCESS", data: { diceResult: 3, rewardName: "源土", remainingDiceCount: 0 } };
    }
    return baseFetchJson(endpoint, body);
  };
}

test("skips daily claims and calls getfullPrize when all days are already signed", async () => {
  const calls = [];
  const fetchJson = async (endpoint, body) => {
    calls.push({ endpoint, body });

    if (endpoint === "/webapi/signIn/getSignInList") {
      return {
        state: 200,
        message: "SUCCESS",
        data: {
          signDay: 30,
          totalDay: 30,
          fullPrizeStatus: 0,
          curYear: 2026,
          todayDate: "04.30",
          signInDateList: [
            { dateNo: 30, prizeName: "Day 30 reward", prizeNum: 1, status: 0 },
          ],
        },
      };
    }

    if (endpoint === "/webapi/signIn/getfullPrize") {
      return { state: 200, message: "SUCCESS", data: { prizeName: "Full month reward" } };
    }

    return makeDiceMock(async () => { throw new Error(`Unexpected endpoint ${endpoint}`); })(endpoint, body);
  };

  const result = await runClaimSequence({
    userId: "450032",
    fetchJson,
  });

  assert.equal(calls[1].endpoint, "/webapi/signIn/getfullPrize");
  assert.equal(result.taskPrizeAlreadyClaimed, true);
  assert.equal(result.fullPrizeClaimed, true);
  assert.equal(result.diceDailyTask1Claimed, true);
  assert.equal(result.diceDailyTask2Claimed, true);
  assert.equal(result.diceGameRolls, 1);
});

test("skips daily claims when all days signed, calls getfullPrize", async () => {
  const calls = [];
  const fetchJson = async (endpoint, body) => {
    calls.push({ endpoint, body });

    if (endpoint === "/webapi/signIn/getSignInList") {
      return {
        state: 200,
        message: "SUCCESS",
        data: {
          signDay: 30,
          totalDay: 30,
          fullPrizeStatus: 1,
          curYear: 2026,
          todayDate: "04.30",
          signInDateList: [
            { dateNo: 30, prizeName: "Day 30 reward", prizeNum: 1, status: 0 },
          ],
        },
      };
    }

    if (endpoint === "/webapi/signIn/getfullPrize") {
      return { state: 100024, message: "Already claimed" };
    }

    return makeDiceMock(async () => { throw new Error(`Unexpected endpoint ${endpoint}`); })(endpoint, body);
  };

  const result = await runClaimSequence({
    userId: "450032",
    fetchJson,
  });

  assert.equal(result.taskPrizeAlreadyClaimed, true);
  assert.equal(result.fullPrizeClaimed, false);
  assert.equal(result.diceDailyTask1Claimed, true);
  assert.equal(result.diceDailyTask2Claimed, true);
  assert.equal(result.diceGameRolls, 1);
});

test("treats taskPrize state 100005 as already claimed and continues", async () => {
  const calls = [];
  const fetchJson = async (endpoint, body) => {
    calls.push({ endpoint, body });

    if (endpoint === "/webapi/signIn/getSignInList") {
      return {
        state: 200,
        message: "SUCCESS",
        data: {
          signDay: 15,
          totalDay: 30,
          fullPrizeStatus: 0,
          curYear: 2026,
          todayDate: "04.16",
          signInDateList: [
            { dateNo: 16, prizeName: "Day 16 reward", prizeNum: 1, status: 0 },
          ],
        },
      };
    }

    if (endpoint === "/webapi/signIn/doSignin") {
      return { state: 200, message: "SUCCESS" };
    }

    if (endpoint === "/webapi/task/getTaskPrize") {
      return { state: 100005, message: "任务奖励已被领取", data: null };
    }

    if (endpoint === "/webapi/signIn/getfullPrize") {
      return { state: 100024, message: "Already claimed" };
    }

    return makeDiceMock(async () => { throw new Error(`Unexpected endpoint ${endpoint}`); })(endpoint, body);
  };

  const result = await runClaimSequence({
    userId: "450032",
    fetchJson,
  });

  assert.equal(result.taskPrizeAlreadyClaimed, true);
  assert.equal(result.fullPrizeClaimed, false);
  assert.equal(result.steps.find((s) => s.name === "getTaskPrize").alreadyClaimed, true);
  assert.equal(result.diceDailyTask1Claimed, true);
  assert.equal(result.diceDailyTask2Claimed, true);
  assert.equal(result.diceGameRolls, 1);
});

test("calls getfullPrize after completing the last daily sign-in", async () => {
  const calls = [];
  const fetchJson = async (endpoint, body) => {
    calls.push({ endpoint, body });

    if (endpoint === "/webapi/signIn/getSignInList") {
      return {
        state: 200,
        message: "SUCCESS",
        data: {
          signDay: 29,
          totalDay: 30,
          fullPrizeStatus: 0,
          curYear: 2026,
          todayDate: "04.30",
          signInDateList: [
            { dateNo: 30, prizeName: "Day 30 reward", prizeNum: 1, status: 0 },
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

    if (endpoint === "/webapi/signIn/getfullPrize") {
      return { state: 200, message: "SUCCESS", data: { prizeName: "Full month reward" } };
    }

    return makeDiceMock(async () => { throw new Error(`Unexpected endpoint ${endpoint}`); })(endpoint, body);
  };

  const result = await runClaimSequence({
    userId: "450032",
    fetchJson,
  });

  const fullPrizeCalls = calls.filter((c) => c.endpoint === "/webapi/signIn/getfullPrize");
  assert.equal(fullPrizeCalls.length, 1);
  assert.equal(fullPrizeCalls[0].body.month, "202604");
  assert.equal(result.dateNo, 30);
  assert.equal(result.taskPrizeAlreadyClaimed, false);
  assert.equal(result.fullPrizeClaimed, true);
  assert.equal(result.diceDailyTask1Claimed, true);
  assert.equal(result.diceDailyTask2Claimed, true);
  assert.equal(result.diceGameRolls, 1);
});

test("calls startGame multiple times when diceCount > 1", async () => {
  const calls = [];
  const fetchJson = async (endpoint, body) => {
    calls.push({ endpoint, body });

    if (endpoint === "/webapi/signIn/getSignInList") {
      return {
        state: 200,
        message: "SUCCESS",
        data: {
          signDay: 3,
          totalDay: 30,
          fullPrizeStatus: 1,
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

    if (endpoint === "/webapi/signIn/getfullPrize") {
      return { state: 100024, message: "Already claimed" };
    }

    if (endpoint === "/webapi/DiceAct/getDailyTask") {
      return { state: 200, message: "SUCCESS", data: null };
    }

    if (endpoint === "/webapi/DiceAct/getActivityInfo") {
      return { state: 200, message: "SUCCESS", data: { diceCount: 3 } };
    }

    if (endpoint === "/webapi/DiceAct/startGame") {
      return { state: 200, message: "SUCCESS", data: { diceResult: 3, rewardName: "源土", remainingDiceCount: 0 } };
    }

    throw new Error(`Unexpected endpoint ${endpoint}`);
  };

  const result = await runClaimSequence({
    userId: "450032",
    fetchJson,
  });

  const startGameCalls = calls.filter((c) => c.endpoint === "/webapi/DiceAct/startGame");
  assert.equal(startGameCalls.length, 3);
  assert.equal(result.diceGameRolls, 3);
});

test("stops startGame loop on 400002 (no dice)", async () => {
  const calls = [];
  let startGameCallCount = 0;
  const fetchJson = async (endpoint, body) => {
    calls.push({ endpoint, body });

    if (endpoint === "/webapi/signIn/getSignInList") {
      return {
        state: 200,
        message: "SUCCESS",
        data: {
          signDay: 3,
          totalDay: 30,
          fullPrizeStatus: 1,
          signInDateList: [{ dateNo: 4, prizeName: "Day 4 reward", prizeNum: 2, status: 0 }],
        },
      };
    }

    if (endpoint === "/webapi/signIn/doSignin") {
      return { state: 200, message: "SUCCESS" };
    }

    if (endpoint === "/webapi/task/getTaskPrize") {
      return { state: 200, message: "SUCCESS" };
    }

    if (endpoint === "/webapi/signIn/getfullPrize") {
      return { state: 100024, message: "Already claimed" };
    }

    if (endpoint === "/webapi/DiceAct/getDailyTask") {
      return { state: 200, message: "SUCCESS", data: null };
    }

    if (endpoint === "/webapi/DiceAct/getActivityInfo") {
      return { state: 200, message: "SUCCESS", data: { diceCount: 2 } };
    }

    if (endpoint === "/webapi/DiceAct/startGame") {
      startGameCallCount++;
      if (startGameCallCount === 1) {
        return { state: 200, message: "SUCCESS", data: { remainingDiceCount: 1 } };
      }
      return { state: 400002, message: "快去收集骰子参与游戏吧！", data: null };
    }

    throw new Error(`Unexpected endpoint ${endpoint}`);
  };

  const result = await runClaimSequence({
    userId: "450032",
    fetchJson,
  });

  assert.equal(result.diceGameRolls, 1);
  const startGameCalls = calls.filter((c) => c.endpoint === "/webapi/DiceAct/startGame");
  assert.equal(startGameCalls.length, 2);
});