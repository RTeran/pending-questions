import type { ClientModule, ClientPointerEvent } from 'claude-code'

export type ScrollbarProps = { rows: number; start: number; size: number }

type ScrollbarState = { grab?: number }

const positionOf = (event: ClientPointerEvent) => event.fine?.y ?? event.y

export const ratioOf = (y: number, grab: number, { rows, size }: ScrollbarProps) => {
  const travel = rows - size
  return travel <= 0 ? 0 : Math.min(1, Math.max(0, (y - grab) / travel))
}

const Scrollbar: ClientModule<ScrollbarProps, ScrollbarState> = (props, surface) => {
  const { Box, Text } = surface.elements
  const { rows, start, size } = props

  surface.onPointer(event => {
    const y = positionOf(event)
    if (event.type === 'down' && event.button === 'left') {
      const isOnThumb = event.y >= start && event.y < start + size
      const thumbMiddle = size / 2
      const grab = isOnThumb ? y - start : thumbMiddle
      surface.setState({ grab })
      surface.post({ ratio: ratioOf(y, grab, props) })
      return
    }
    const grab = surface.state?.grab
    if (grab === undefined) return
    const isReleased = event.type === 'up' || (event.type === 'move' && event.button === undefined)
    if (isReleased) surface.setState({})
    else if (event.type === 'move') surface.post({ ratio: ratioOf(y, grab, props) })
  })

  return (
    <Box flexDirection="column">
      {Array.from({ length: rows }, (_, row) =>
        row >= start && row < start + size ? (
          <Text key={`scrollbar-${row}`}>█</Text>
        ) : (
          <Text key={`scrollbar-${row}`} dimColor>
            │
          </Text>
        ),
      )}
    </Box>
  )
}

export default Scrollbar
