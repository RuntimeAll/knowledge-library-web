import test from "node:test";
import assert from "node:assert/strict";
import { unwrap, ClientApiError } from "../src/adapters/client/http";
test("服务异常不把SQL与内部路径展示给手机，仍保留未知结果保护", () => {
  assert.throws(
    () =>
      unwrap({
        code: 500,
        msg: "SQLSyntaxErrorException Table secret.schema missing /private/server.xml",
      }),
    (e: unknown) =>
      e instanceof ClientApiError &&
      e.code === "500" &&
      e.uncertain &&
      !/SQL|secret|private/.test(e.message),
  );
});
test("业务校验消息与成功响应保持原协议", () => {
  assert.throws(
    () => unwrap({ code: 409, msg: "当前成品已经变化，请刷新" }),
    (e: unknown) =>
      e instanceof ClientApiError &&
      e.code === "409" &&
      !e.uncertain &&
      e.message === "当前成品已经变化，请刷新",
  );
  assert.deepEqual(unwrap({ code: 200, data: { state: "PENDING" } }), {
    state: "PENDING",
  });
});
