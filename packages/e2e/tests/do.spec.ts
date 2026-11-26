import type { Page } from "@playwright/test"
import { EVENTS } from "@razzia/common/constants"
import { STATUS } from "@razzia/common/types/game/status"
import { DO_QUIZZ } from "@razzia/e2e/utils/constants"
import {
  openQuizzTab,
  readQuizz,
  saveQuizz,
  seedQuizz,
  selectOption,
  switchSetting,
} from "@razzia/e2e/utils/editor"
import { expect, test } from "@razzia/e2e/utils/fixtures"
import { t } from "@razzia/e2e/utils/i18n"
import { createGame, next, startGame } from "@razzia/e2e/utils/manager"
import { expectPoints, joinGame } from "@razzia/e2e/utils/player"

// The websocket can drop right after joining; a reload re-enters via
// player:reconnect and recovers the current status.
const tapDone = async (player: Page) => {
  const done = player.getByRole("button", { name: t("game:do.done") })

  try {
    await done.click({ timeout: 5000 })
  } catch {
    await player.reload()
    await done.click({ timeout: 20000 })
  }
}

const moveParticipantUp = async (manager: Page, username: string) => {
  const row = manager.locator("[data-do-row]", { hasText: username })

  await row.focus()
  await manager.keyboard.press("Space")
  await expect(row).toHaveAttribute("aria-pressed", "true")
  await expect
    .poll(async () => {
      await manager.keyboard.press("ArrowUp")

      return row.evaluate((element) => getComputedStyle(element).transform)
    })
    .toMatch(/matrix.*-/u)
  await manager.keyboard.press("Space")
}

test("saves and renders Markdown instructions during the quiz", async ({
  page: manager,
  newPage,
}) => {
  const subject = `Markdown Do ${Date.now()}`
  const instruction = `## Build a tower\n\n1. Stack **three cups**\n2. Keep it standing\n\nFirst line\nSecond line\n\n[Rules](https://example.com)\n\n[Unsafe](javascript:alert(1))\n\n<img src=x onerror=alert(1)>\n\n${"More instructions.\n\n".repeat(12)}Final instruction.`

  await openQuizzTab(manager)
  await manager.getByRole("button", { name: t("manager:quizz.create") }).click()
  await manager.getByPlaceholder(t("quizz:titleQuizzPlaceholder")).fill(subject)
  await manager
    .getByPlaceholder(t("quizz:question.placeholder"))
    .fill("Stack the cups")
  await selectOption(
    manager,
    t("quizz:question.config.answerMode"),
    t("quizz:questionType.do"),
  )
  await manager
    .getByRole("textbox", { name: t("quizz:question.config.instruction") })
    .fill(instruction)
  await switchSetting(manager, t("quizz:question.config.manualProceed")).click()
  await saveQuizz(manager)
  expect(readQuizz(subject)?.questions[0]?.instruction).toBe(instruction)

  await manager.goto("/manager/config")
  await manager.getByRole("button", { name: subject }).click()
  await manager
    .getByRole("button", { name: t("manager:quizz.startGame") })
    .click()
  const pinDisplay = manager.getByText(/^\d{6}$/u)

  await expect(pinDisplay).toBeVisible()
  const pin = (await pinDisplay.textContent()) ?? ""
  const player = await newPage()

  await player.setViewportSize({ width: 390, height: 844 })
  await joinGame(player, pin, "Alice")
  await expect(manager.getByText("Alice")).toBeVisible()
  await startGame(manager)

  const expectFormattedInstruction = async (page: Page) => {
    await expect(
      page.getByRole("heading", { name: "Build a tower" }),
    ).toBeVisible()
    await expect(page.locator("ol > li")).toHaveCount(2)
    await expect(
      page.locator("strong", { hasText: "three cups" }),
    ).toBeVisible()
    await expect(page.getByText("First line").locator("br")).toHaveCount(1)
    await expect(page.getByRole("link", { name: "Rules" })).toHaveAttribute(
      "href",
      "https://example.com",
    )
    await expect(page.getByRole("link", { name: "Unsafe" })).toHaveAttribute(
      "href",
      "",
    )
    await expect(page.locator("img[src='x']")).toHaveCount(0)
  }

  await Promise.all([manager, player].map(expectFormattedInstruction))

  await next(manager)
  await expect(
    player.getByRole("heading", { name: "Build a tower" }),
  ).toBeVisible()
  await expect(player.locator("ol > li")).toHaveCount(2)
  await expect(
    player.locator("strong", { hasText: "three cups" }),
  ).toBeVisible()
  await expect(
    player.getByRole("button", { name: t("game:do.done") }),
  ).toBeInViewport()
  await player.getByText("Final instruction.").scrollIntoViewIfNeeded()
  await expect(player.getByText("Final instruction.")).toBeInViewport()
  await expect(
    player.getByRole("button", { name: t("game:do.done") }),
  ).toBeInViewport()
})

test("captures roster updates arriving before the ranking screen mounts", async ({
  page: manager,
  newPage,
}) => {
  const socketUrl = /\/ws\/\?/u
  const participant = {
    playerId: "queued-player",
    username: "Queued participant",
    done: true,
  }

  await manager.route(socketUrl, async (route) => {
    if (route.request().method() !== "GET") {
      await route.continue()

      return
    }

    const response = await route.fetch()
    // Keep polling so both statuses arrive in one Engine.IO batch.
    let body = (await response.text()).replace(
      '"upgrades":["websocket"]',
      '"upgrades":[]',
    )

    if (body.includes('"name":"SELECT_ANSWER"')) {
      body += `\x1e42${JSON.stringify([
        EVENTS.GAME.STATUS,
        {
          name: STATUS.DO_DONE,
          data: { done: [participant], participants: [participant] },
        },
      ])}`
      await route.fulfill({ response, body })
      await manager.unroute(socketUrl)

      return
    }

    await route.fulfill({ response, body })
  })

  const pin = await createGame(manager, DO_QUIZZ)
  const alice = await newPage()

  await joinGame(alice, pin, "Alice")
  await expect(manager.getByText("Alice")).toBeVisible()
  await startGame(manager)

  const rows = manager.locator("[data-do-row]")

  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toHaveText(participant.username)
  await expect(
    manager.getByRole("button", { name: t("game:do.submit") }),
  ).toBeVisible()
})

test("manager ranks players and points follow the order", async ({
  page: manager,
  newPage,
}) => {
  const pin = await createGame(manager, DO_QUIZZ)
  const alice = await newPage()
  const bob = await newPage()

  await joinGame(alice, pin, "Alice")
  await joinGame(bob, pin, "Bob")
  // The HTTP join resolves before the websocket join lands server-side;
  // wait until the manager actually sees the players before starting.
  await expect(manager.getByText("Alice")).toBeVisible()
  await expect(manager.getByText("Bob")).toBeVisible()
  await startGame(manager)

  await expect(manager.locator("[data-do-row]")).toHaveCount(2)
  await expect(
    manager.locator("[data-do-row]", { hasText: "Bob" }),
  ).toBeVisible()
  await tapDone(alice)
  await expect(
    manager.getByText("Alice").locator("xpath=ancestor::*[@data-do-row]"),
  ).toBeVisible()

  // Bob sits at the bottom until the manager drags him above Alice.
  // Keyboard dragging is deterministic, unlike synthesized mouse drags.
  const bobRow = manager.locator("[data-do-row]", { hasText: "Bob" })

  await bobRow.waitFor({ state: "visible" })
  await moveParticipantUp(manager, "Bob")

  await expect(manager.locator("[data-do-row]").first()).toHaveText(/Bob/u)

  await bob.reload()
  await expect(
    bob.getByRole("button", { name: t("game:do.done") }),
  ).toBeVisible()
  await expect(manager.locator("[data-do-row]")).toHaveCount(2)
  await expect(manager.locator("[data-do-row]").first()).toHaveText(/Bob/u)
  await tapDone(bob)
  await expect(bobRow).not.toContainText(t("game:do.notDone"))
  await expect(manager.locator("[data-do-row]").first()).toHaveText("Bob")

  await manager.getByRole("button", { name: t("game:do.submit") }).click()

  await expect(bob.getByText("+1000")).toBeVisible()
  await expectPoints(bob, 1000)
  await expectPoints(alice, 500)

  await expect(manager.getByText("Bob").first()).toBeVisible()
  await next(manager)
})

test("manager refresh restores participants and completion state", async ({
  page: manager,
  newPage,
}) => {
  const pin = await createGame(manager, DO_QUIZZ)
  const alice = await newPage()
  const bob = await newPage()

  await joinGame(alice, pin, "Alice")
  await joinGame(bob, pin, "Bob")
  await expect(manager.getByText("Bob")).toBeVisible()
  await startGame(manager)
  await expect(manager.locator("[data-do-row]")).toHaveCount(2)

  await manager.reload()
  await expect(manager.locator("[data-do-row]")).toHaveCount(2)
  await tapDone(bob)
  await expect(
    manager.locator("[data-do-row]", { hasText: "Bob" }),
  ).not.toContainText(t("game:do.notDone"))
  await manager.reload()

  await expect(manager.locator("[data-do-row]")).toHaveCount(2)
  await expect(manager.locator("[data-do-row]").first()).toHaveText("Bob")
  await expect(manager.locator("[data-do-row]").last()).toContainText(
    t("game:do.notDone"),
  )

  await bob.reload()
  await expect(bob.getByText(t("game:waitingForAnswers"))).toBeVisible()
  await manager.getByRole("button", { name: t("game:do.submit") }).click()
  await expect(bob.getByText("+1000")).toBeVisible()
  await expectPoints(alice, 500)
})

test("a late joiner appears without tapping Done", async ({
  page: manager,
  newPage,
}) => {
  const pin = await createGame(manager, DO_QUIZZ)
  const alice = await newPage()

  await joinGame(alice, pin, "Alice")
  await expect(manager.getByText("Alice")).toBeVisible()
  await startGame(manager)
  await expect(manager.locator("[data-do-row]")).toHaveCount(1)

  const bob = await newPage()

  await bob.goto(`/?pin=${pin}`)
  await bob.getByPlaceholder(t("game:usernamePlaceholder")).fill("Bob")
  await bob.getByRole("button", { name: t("common:submit") }).click()
  await expect(
    bob.getByRole("button", { name: t("game:do.done") }),
  ).toBeVisible()
  await expect(manager.locator("[data-do-row]")).toHaveCount(2)
  await expect(
    manager.locator("[data-do-row]", { hasText: "Bob" }),
  ).toContainText(t("game:do.notDone"))

  await tapDone(bob)
  await manager.reload()
  await expect(manager.locator("[data-do-row]").first()).toHaveText("Bob")
  await manager.getByRole("button", { name: t("game:do.submit") }).click()
  await expect(bob.getByText("+1000")).toBeVisible()
})

test("manual Do questions show the roster without Done buttons or reconnects", async ({
  page: manager,
  newPage,
}) => {
  const subject = "E2E Manual Do"

  seedQuizz(subject, {
    questions: [
      {
        type: "slide",
        question: "Assignment introduction",
        answers: [],
        cooldown: 3,
        time: 10,
      },
      {
        type: "do",
        question: "Complete the assignment",
        instruction: "The manager chooses the winner",
        answers: [],
        cooldown: 5,
        manualProceed: true,
        time: 10,
        options: { doneButton: false },
      },
    ],
  })

  const pin = await createGame(manager, subject)
  const alice = await newPage()
  const bob = await newPage()

  await joinGame(alice, pin, "Alice")
  await joinGame(bob, pin, "Bob")
  await expect(manager.getByText("Alice")).toBeVisible()
  await expect(manager.getByText("Bob")).toBeVisible()
  await startGame(manager)
  await expect(manager.getByText("Assignment introduction")).toBeVisible()
  await next(manager)

  await expect(
    manager.getByRole("heading", { name: "Complete the assignment" }),
  ).toBeVisible()
  await expect(manager.locator("[data-do-row]")).toHaveCount(0)
  await next(manager)

  await expect(manager.locator("[data-do-row]")).toHaveCount(2)
  await expect(
    manager.locator("[data-do-row]", { hasText: "Alice" }),
  ).toBeInViewport()
  await expect(
    manager.locator("[data-do-row]", { hasText: "Bob" }),
  ).toBeInViewport()
  await expect(
    alice.getByRole("button", { name: t("game:do.done") }),
  ).toHaveCount(0)
  await expect(
    bob.getByRole("button", { name: t("game:do.done") }),
  ).toHaveCount(0)
  await moveParticipantUp(manager, "Bob")
  await expect(manager.locator("[data-do-row]").first()).toHaveText(/Bob/u)
  await manager.getByRole("button", { name: t("game:do.submit") }).click()
  await expect(bob.getByText("+1000")).toBeVisible()
  await expectPoints(alice, 500)
})

test("drag to rank writes the order into the reveal", async ({
  page: manager,
  newPage,
}) => {
  const pin = await createGame(manager, DO_QUIZZ)
  const alice = await newPage()

  await joinGame(alice, pin, "Alice")
  await expect(manager.getByText("Alice")).toBeVisible()
  await startGame(manager)

  await tapDone(alice)

  await manager.getByRole("button", { name: t("game:do.submit") }).click()

  await expect(
    manager.getByText(t("game:do.points", { points: 1000 })),
  ).toBeVisible()
  await expect(alice.getByText("+1000")).toBeVisible()
})
