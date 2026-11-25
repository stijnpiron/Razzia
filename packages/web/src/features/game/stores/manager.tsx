import {
  createDefaultGameSettings,
  QUESTION_TYPES,
} from "@razzia/common/constants"
import type { GameSettings, Player } from "@razzia/common/types/game"
import {
  STATUS,
  type DoParticipant,
  type StatusDataMap,
} from "@razzia/common/types/game/status"
import type { Status } from "@razzia/web/features/game/utils/createStatus"
import { create } from "zustand"

interface ManagerState<T> {
  gameId: string | null
  inviteCode: string | null
  settings: GameSettings
  locked: boolean
  status: Status<T> | null
  players: Player[]
}

type ManagerStore<T> = ManagerState<T> & {
  updateManager: (_state: Partial<ManagerState<T>>) => void
  updateDoParticipants: (_participants: DoParticipant[]) => void
  resetManager: () => void
}

const initialState: ManagerState<StatusDataMap> = {
  gameId: null,
  inviteCode: null,
  settings: createDefaultGameSettings(),
  locked: false,
  status: null,
  players: [],
}

export const useManagerStore = create<ManagerStore<StatusDataMap>>((set) => ({
  ...initialState,

  updateManager: (state) => set(state),

  updateDoParticipants: (participants) =>
    set((state) => {
      const { status } = state

      if (
        status?.name !== STATUS.SELECT_ANSWER ||
        status.data.questionType !== QUESTION_TYPES.DO
      ) {
        return state
      }

      return {
        status: {
          ...status,
          data: { ...status.data, doParticipants: participants },
        },
      }
    }),

  resetManager: () => set(initialState),
}))
