import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import type { WaClient } from "zapo-js"
import type { GroupParticipantRecord, GroupSummary } from "./types.js"
import { APP_CONFIG } from "./config.js"

/**
 * Fetch all sub-groups and announcement groups under community parent groups.
 */
export async function fetchCommunitySubGroups(
  client: WaClient,
  parentCommunities: any[]
): Promise<GroupSummary[]> {
  const chunkSize = 15
  const uncoveredGroups: GroupSummary[] = []

  for (let i = 0; i < parentCommunities.length; i += chunkSize) {
    const chunk = parentCommunities.slice(i, i + chunkSize)
    const results = await Promise.all(
      chunk.map(async (community) => {
        try {
          const subData = await client.group.fetchSubGroups(community.id)
          return { community, subData }
        } catch {
          return null
        }
      })
    )

    for (const item of results) {
      if (!item || !item.subData) continue
      const { community, subData } = item

      // Announcement Group
      if (subData.announcementGroup && subData.announcementGroup.jid) {
        uncoveredGroups.push({
          id: subData.announcementGroup.jid,
          subject: subData.announcementGroup.subject || `${community.subject} (Announcements)`,
          parentCommunityId: community.id,
          parentCommunityName: community.subject,
          groupType: "announcement",
          participantCount: (subData.announcementGroup as any).size || 0,
          creation: subData.announcementGroup.subjectTime,
          defaultSubgroup: true
        })
      }

      // Regular Community Sub-groups
      if (Array.isArray(subData.subGroups)) {
        for (const sg of subData.subGroups) {
          if (!sg || !sg.jid) continue
          uncoveredGroups.push({
            id: sg.jid,
            subject: sg.subject || "Community Subgroup",
            parentCommunityId: community.id,
            parentCommunityName: community.subject,
            groupType: "community_subgroup",
            participantCount: (sg as any).size || 0,
            creation: sg.subjectTime,
            defaultSubgroup: false
          })
        }
      }
    }
  }

  return uncoveredGroups
}

/**
 * List all groups the account participates in, with optional deep discovery of community sub-groups.
 */
export async function listAllGroups(
  client: WaClient,
  includeCommunities: boolean = true
): Promise<GroupSummary[]> {
  const rawGroups = await client.group.queryAllGroups()

  const parentCommunityMap = new Map<string, string>()
  const existingMap = new Map<string, GroupSummary>()

  for (const g of rawGroups) {
    const id = (g as any).id || g.jid || ""
    if (!id) continue

    const isParent = Boolean(g.isParentGroup)
    if (isParent) {
      parentCommunityMap.set(id, g.subject || "Community")
    }

    let groupType: GroupSummary["groupType"] = "group"
    if (isParent) {
      groupType = "community"
    } else if (g.defaultSubgroup) {
      groupType = "announcement"
    } else if (g.linkedParentJid) {
      groupType = "community_subgroup"
    }

    existingMap.set(id, {
      ...g,
      id,
      subject: g.subject || "Unnamed Group",
      participantCount: (g.size || (Array.isArray((g as any).participants) ? (g as any).participants.length : 0)),
      isParentGroup: isParent,
      linkedParentJid: g.linkedParentJid,
      defaultSubgroup: g.defaultSubgroup,
      generalSubgroup: g.generalSubgroup,
      parentCommunityId: g.linkedParentJid,
      groupType
    })
  }

  // Backfill parent community names for directly linked subgroups
  for (const group of existingMap.values()) {
    if (group.linkedParentJid && parentCommunityMap.has(group.linkedParentJid)) {
      group.parentCommunityName = parentCommunityMap.get(group.linkedParentJid)
      if (group.groupType === "group") group.groupType = "community_subgroup"
    }
  }

  if (includeCommunities) {
    const parentGroups = Array.from(existingMap.values()).filter((g) => g.isParentGroup)
    if (parentGroups.length > 0) {
      const communitySubGroups = await fetchCommunitySubGroups(client, parentGroups)
      for (const sub of communitySubGroups) {
        if (existingMap.has(sub.id)) {
          const existing = existingMap.get(sub.id)!
          existing.parentCommunityId = sub.parentCommunityId
          existing.parentCommunityName = sub.parentCommunityName
          existing.groupType = sub.groupType
          if (sub.subject && (!existing.subject || existing.subject === "Unnamed Group")) {
            existing.subject = sub.subject
          }
          if (sub.participantCount && (!existing.participantCount || existing.participantCount === 0)) {
            existing.participantCount = sub.participantCount
          }
        } else {
          existingMap.set(sub.id, sub)
        }
      }

    // Resolve real subjects for any remaining Unnamed Groups
    const unnamed = Array.from(existingMap.values()).filter(
      (g) => !g.subject || g.subject === "Unnamed Group"
    )
    if (unnamed.length > 0) {
      await Promise.all(
        unnamed.slice(0, 30).map(async (ug) => {
          try {
            const meta = await client.group.queryGroupMetadata(ug.id)
            if (meta?.subject) {
              ug.subject = meta.subject
            }
          } catch {}
        })
      )
    }
    }
  }

  return Array.from(existingMap.values())
}

/**
 * Fetch full metadata and participant list for a specific group.
 */
export async function getGroupMetadata(client: WaClient, groupJid: string) {
  return await client.group.queryGroupMetadata(groupJid)
}

/**
 * Helper to parse participants array from raw metadata or participant objects.
 */
function parseParticipantArray(rawParticipants: any[], myJid: string): GroupParticipantRecord[] {
  return rawParticipants.map((p: any) => {
    const rawJid = p.jid || p.id || ""
    const rawPhone = p.phoneNumber || rawJid
    const phone = rawPhone.split("@")[0]?.split(":")[0] || ""
    const role: "admin" | "superadmin" | "member" =
      p.isSuperAdmin || p.admin === "superadmin"
        ? "superadmin"
        : p.isAdmin || p.admin === "admin"
        ? "admin"
        : "member"
    const isMe = myJid ? rawJid.includes(myJid.split("@")[0]?.split(":")[0] || "---") : false

    return {
      jid: rawJid,
      phone,
      role,
      isMe
    }
  })
}

/**
 * Extract all member contacts and phone numbers from a group or entire community.
 */
export async function extractGroupParticipants(
  client: WaClient,
  groupJid: string
): Promise<GroupParticipantRecord[]> {
  const myJid = client.getCredentials()?.meJid || ""
  const metadata = await client.group.queryGroupMetadata(groupJid)

  const directParticipants = metadata && Array.isArray((metadata as any).participants) 
    ? parseParticipantArray((metadata as any).participants, myJid) 
    : []

  // If this group is a Community Parent Group, recursively collect members from its sub-groups
  if (metadata?.isParentGroup) {
    try {
      const subData = await client.group.fetchSubGroups(groupJid)
      const allExtracted: GroupParticipantRecord[] = [...directParticipants]

      const targetsToExtract: string[] = []
      if (subData?.announcementGroup?.jid) {
        targetsToExtract.push(subData.announcementGroup.jid)
      }
      if (Array.isArray(subData?.subGroups)) {
        for (const sg of subData.subGroups) {
          if (sg?.jid) targetsToExtract.push(sg.jid)
        }
      }

      // Fetch participants from all subgroups in parallel batches
      const chunkSize = 5
      for (let i = 0; i < targetsToExtract.length; i += chunkSize) {
        const chunk = targetsToExtract.slice(i, i + chunkSize)
        const chunkResults = await Promise.all(
          chunk.map(async (subJid) => {
            try {
              const meta = await client.group.queryGroupMetadata(subJid)
              if (meta && Array.isArray((meta as any).participants)) {
                return parseParticipantArray((meta as any).participants, myJid)
              }
              return []
            } catch {
              return []
            }
          })
        )
        for (const list of chunkResults) {
          allExtracted.push(...list)
        }
      }

      // Deduplicate participants by phone (or JID if phone not available)
      const seen = new Set<string>()
      const deduped: GroupParticipantRecord[] = []
      for (const p of allExtracted) {
        const key = p.phone || p.jid
        if (!key || seen.has(key)) continue
        seen.add(key)
        deduped.push(p)
      }
      return deduped
    } catch {
      return directParticipants
    }
  }

  return directParticipants
}

/**
 * Convert participant records into standard CSV format.
 */
export function generateParticipantsCSV(
  participants: GroupParticipantRecord[],
  groupSubject: string = ""
): string {
  const cleanSubject = groupSubject.replace(/"/g, '""')
  const headers = ["Phone Number", "Full JID", "Role", "Is Self", "Group Name"]
  const rows = participants.map((p) => [
    `"${p.phone}"`,
    `"${p.jid}"`,
    `"${p.role}"`,
    `"${p.isMe ? "Yes" : "No"}"`,
    `"${cleanSubject}"`
  ])

  return [headers.join(","), ...rows.map((r) => r.join(","))].join("\n")
}

/**
 * Save participants to a CSV file in the exports directory.
 */
export function exportParticipantsToFile(
  participants: GroupParticipantRecord[],
  groupSubject: string = "group_contacts"
): { filePath: string; fileName: string; csvContent: string } {
  const exportDir = APP_CONFIG.exportDir
  mkdirSync(exportDir, { recursive: true })

  const safeSubject = groupSubject.replace(/[^a-zA-Z0-9_-]/g, "_").substring(0, 30)
  const fileName = `${safeSubject}_${Date.now()}.csv`
  const filePath = join(exportDir, fileName)

  const csvContent = generateParticipantsCSV(participants, groupSubject)
  writeFileSync(filePath, csvContent, "utf8")

  return { filePath, fileName, csvContent }
}
