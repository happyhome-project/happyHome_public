import { homeExpiryTime } from '../collaboration-expiry'
import { buildInitialCollaborationTemplates, normalizeCollaborationTemplate, collaborationTemplateAsSection } from '../collaboration-templates'
import { validateContentValues } from '../../lib/post-validate'

const departure = '2026-12-13T14:00:00'
const start = Date.parse('2026-12-13T06:00:00Z')
const invite = { activity_invite_title: '出游', activity_invite_starts_at: departure }

test('departure uses Beijing time and explicit offsets, unknown times remain visible', () => {
  for (const time of [departure, '2026-12-13 14:00', '2026-12-13T06:00:00.000Z', departure + '+08:00']) {
    expect(homeExpiryTime('carpool', { content: { carpool_departure_time: time } })).toBe(start)
  }
  expect(homeExpiryTime('carpool', { content: { carpool_departure_time: 'invalid' } })).toBe(Infinity)
  expect(homeExpiryTime('other', { content: invite })).toBe(Infinity)
})

test('invites use end time when present and otherwise expire at departure', () => {
  expect(homeExpiryTime('activity_invite', { content: invite })).toBe(start)
  expect(homeExpiryTime('activity_invite', { eventStartsAt: departure })).toBe(start)
  expect(homeExpiryTime('activity_invite', { content: {
    ...invite, activity_invite_ends_at: '2026-12-14T14:00:00',
  } })).toBe(start + 86400000)
})

test('existing templates gain one optional end field and reject invalid ranges', () => {
  const template = buildInitialCollaborationTemplates()[1]
  const legacy = { ...template, widgets: template.widgets.filter(w => w.fieldKey !== 'endsAt') }
  const section = collaborationTemplateAsSection(normalizeCollaborationTemplate(legacy))
  expect(section.widgets).toEqual(template.widgets)
  expect(section.widgets[2].required).toBe(false)
  expect(() => validateContentValues(section, invite)).not.toThrow()
  for (const end of [departure, '2026-12-12T14:00:00', 'bad']) {
    expect(() => validateContentValues(section, { ...invite, activity_invite_ends_at: end })).toThrow('结束时间')
  }
})
