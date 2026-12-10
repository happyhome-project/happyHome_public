import { archivePostTopicId, buildArchiveSortKey, buildPinnedArchiveSortKey, archiveTopicId, reconcileArchivePostTopicsInTransaction } from '../archive-topic-index'
import type { DbTransaction } from '../db'

test('archive post topic ids are deterministic and topic-specific', () => {
  expect(archivePostTopicId('post-1', '亲子')).toBe(archivePostTopicId('post-1', '亲子'))
  expect(archivePostTopicId('post-1', '亲子')).not.toBe(archivePostTopicId('post-1', '闲置'))
  expect(archivePostTopicId('post-1', '亲子')).toMatch(/^apt_[a-f0-9]{40}$/)
})

test('archive sort keys order equal timestamps by post id', () => {
  expect(buildArchiveSortKey('2026-07-14T12:00:00.000Z', 'post-b'))
    .toBe('2026-07-14T12:00:00.000Z_post-b')
})

test('pinned archive sort keys sort above creation-time keys in descending queries', () => {
  const pinned = buildPinnedArchiveSortKey('2026-01-01T00:00:00.000Z', 'post-old')
  const newestNormal = buildArchiveSortKey('2099-12-31T23:59:59.999Z', 'post-new')

  expect([newestNormal, pinned].sort().reverse()).toEqual([pinned, newestNormal])
})

test('archive topic projection uses only one document operation at a time on a CloudBase transaction', async () => {
  const post = {
    _id: 'post-1', communityId: 'community-1', topics: ['成长'],
    createdAt: '2026-12-10T02:13:00.000Z', status: 'active', auditStatus: 'pending',
  }
  const writes: Array<{ collection: string; id: string; data: object }> = []
  let reading = false
  const transaction = {
    collection: (collection: string) => ({
      doc: (id: string) => ({
        async get() {
          if (reading) throw new Error('document.get:fail [ResourceUnavailable.TransactionBusy]')
          reading = true
          try {
            await Promise.resolve()
            return { data: null }
          } finally {
            reading = false
          }
        },
        async set({ data }: { data: object }) {
          writes.push({ collection, id, data })
        },
      }),
    }),
  } as unknown as DbTransaction

  await reconcileArchivePostTopicsInTransaction(transaction, post, {
    references: [{ topicKey: '成长', displayName: '成长' }],
    existingLinks: [],
  }, post.createdAt)

  expect(writes).toEqual([
    { collection: 'archive_topics', id: archiveTopicId(post.communityId, '成长'), data: expect.objectContaining({ topicKey: '成长' }) },
    {
      collection: 'archive_post_topics', id: archivePostTopicId(post._id, '成长'),
      data: expect.objectContaining({ postId: post._id, topicKey: '成长', auditStatus: 'pending' }),
    },
  ])
})
