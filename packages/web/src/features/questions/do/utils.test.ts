import { QUESTION_TYPES } from "@razzia/common/constants"
import { STATUS } from "@razzia/common/types/game/status"
import { useManagerStore } from "@razzia/web/features/game/stores/manager"
import { mergeDoParticipants } from "@razzia/web/features/questions/do/utils"
import { afterEach, describe, expect, it } from "vitest"

afterEach(() => useManagerStore.getState().resetManager())

describe("Do participant updates", () => {
  it("preserves manual ranking while updating completion and roster membership", () => {
    const alice = { playerId: "alice", username: "Alice", done: false }
    const bob = { playerId: "bob", username: "Bob", done: false }
    const removed = { playerId: "removed", username: "Removed", done: true }
    const carol = { playerId: "carol", username: "Carol", done: false }

    expect(
      mergeDoParticipants({
        current: [bob, removed, alice],
        participants: [{ ...alice, done: true }, bob, carol],
      }),
    ).toEqual([bob, { ...alice, done: true }, carol])
  })

  it("populates an empty list from the server snapshot", () => {
    const participants = [
      { playerId: "bob", username: "Bob", done: true },
      { playerId: "alice", username: "Alice", done: false },
    ]

    expect(mergeDoParticipants({ current: [], participants })).toEqual(
      participants,
    )
    expect(
      mergeDoParticipants({ current: participants, participants: [] }),
    ).toEqual([])
  })

  it("does not restore the answer screen when an update arrives after reveal", () => {
    const { updateManager, updateDoParticipants } = useManagerStore.getState()

    updateManager({
      status: {
        name: STATUS.SHOW_RESPONSES,
        data: {
          question: "Complete the assignment",
          responses: {},
          answers: [],
          type: QUESTION_TYPES.DO,
        },
      },
    })
    const { status } = useManagerStore.getState()

    updateDoParticipants([{ playerId: "alice", username: "Alice", done: true }])

    expect(useManagerStore.getState().status).toBe(status)
  })
})
