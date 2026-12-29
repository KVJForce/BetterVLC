import { parentPort, workerData } from 'node:worker_threads'
import { alignSubtitles, speechScore, type Span } from '../shared/subtitleSync'

// The search takes seconds on a long film, so it runs off the main thread.
const { levels, spans } = workerData as { levels: Float32Array; spans: Span[] }
parentPort?.postMessage(alignSubtitles(speechScore(levels), spans))
