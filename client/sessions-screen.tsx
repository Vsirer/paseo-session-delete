import { type PluginScreenProps, usePaseo, useRpc } from "@getpaseo/plugin/client";
import { Icon, Loading, ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { type DeleteSessionTarget, deleteSessionsRpc } from "../shared/delete";

type FilterMode = "all" | "archived" | "active";

interface SessionRow {
  id: string;
  title: string;
  provider: string;
  cwd: string;
  folder: string;
  status: string;
  archived: boolean;
  updatedAt: string;
  sessionId: string | null;
}

function getFolderName(cwd: string): string {
  const trimmed = cwd.replace(/\/+$/, "");
  if (!trimmed) return "";
  const idx = trimmed.lastIndexOf("/");
  return idx >= 0 ? trimmed.slice(idx + 1) : trimmed;
}

function formatTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "";
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60_000));
  if (diffMin < 1) return "刚刚";
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小时前`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} 天前`;
}

export function SessionsScreen({ theme, layout, host, params }: PluginScreenProps) {
  const paseo = usePaseo();
  const runDelete = useRpc(deleteSessionsRpc);
  const toast = useToast();
  const queryClient = useQueryClient();

  const [filter, setFilter] = useState<FilterMode>("all");
  const [cleanCli, setCleanCli] = useState(true);
  const [confirmId, setConfirmId] = useState<string | null>(params.agentId ?? null);
  const [confirmPurgeArchived, setConfirmPurgeArchived] = useState(false);

  useEffect(() => {
    if (params.agentId) {
      setConfirmId(params.agentId);
      setConfirmPurgeArchived(false);
    }
  }, [params.agentId]);

  const queryKey = ["session-delete", "list", host.id];

  const sessionsQuery = useQuery({
    queryKey,
    queryFn: async (): Promise<SessionRow[]> => {
      const result = await paseo.agents.list({
        includeBackground: true,
        filter: { includeArchived: true },
      });
      return result.entries
        .map(({ agent }) => ({
          id: agent.id,
          title: agent.title?.trim() || agent.id.slice(0, 8),
          provider: agent.provider,
          cwd: agent.cwd,
          folder: getFolderName(agent.cwd),
          status: agent.status,
          archived: Boolean(agent.archivedAt),
          updatedAt: agent.updatedAt,
          sessionId: agent.persistence?.sessionId ?? null,
        }))
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    },
    staleTime: 0,
  });

  const deleteMutation = useMutation({
    mutationFn: async (items: DeleteSessionTarget[]) =>
      runDelete({ items, cleanProviderFiles: cleanCli }),
    onSuccess: async (res) => {
      setConfirmId(null);
      setConfirmPurgeArchived(false);
      await queryClient.invalidateQueries({ queryKey });
      if (res.failed.length > 0) {
        toast.error(`已删 ${res.deletedIds.length} 个，失败 ${res.failed.length} 个`);
      } else {
        const extra = res.cleanedProviderFiles > 0 ? `（含 ${res.cleanedProviderFiles} 项 CLI 文件）` : "";
        toast.show(`已永久删除 ${res.deletedIds.length} 个会话${extra}`, { variant: "success" });
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "删除失败");
    },
  });

  const allSessions = sessionsQuery.data ?? [];
  const archivedSessions = useMemo(() => allSessions.filter((s) => s.archived), [allSessions]);

  const visibleSessions = useMemo(() => {
    const list = allSessions.filter((s) => {
      if (filter === "archived") return s.archived;
      if (filter === "active") return !s.archived;
      return true;
    });
    if (!params.agentId) return list;
    const focused = list.find((s) => s.id === params.agentId);
    if (!focused) return list;
    return [focused, ...list.filter((s) => s.id !== params.agentId)];
  }, [allSessions, filter, params.agentId]);

  const pad = layout.compact ? 12 : 20;
  const fsSm = theme.fontSize?.sm ?? 12;
  const fsBase = theme.fontSize?.base ?? 14;
  const busy = deleteMutation.isPending;

  const toTarget = (s: SessionRow): DeleteSessionTarget => ({
    id: s.id,
    provider: s.provider,
    cwd: s.cwd,
    sessionId: s.sessionId,
  });

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
      {/* Top toolbar */}
      <View
        style={{
          paddingHorizontal: pad,
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
          gap: 10,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          {/* Filter pills */}
          <View style={{ flexDirection: "row", gap: 6 }}>
            {(
              [
                ["all", `全部 ${allSessions.length}`],
                ["archived", `已归档 ${archivedSessions.length}`],
                ["active", `活跃 ${allSessions.length - archivedSessions.length}`],
              ] as const
            ).map(([key, label]) => {
              const selected = filter === key;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  onPress={() => {
                    setFilter(key);
                    setConfirmPurgeArchived(false);
                  }}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 8,
                    backgroundColor: selected ? theme.colors.accent : theme.colors.surface1,
                    borderWidth: 1,
                    borderColor: selected ? theme.colors.accent : theme.colors.border,
                  }}
                >
                  <Text
                    style={{
                      color: selected ? theme.colors.accentForeground : theme.colors.foreground,
                      fontSize: fsSm,
                      fontWeight: selected ? "600" : "400",
                    }}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Refresh */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="刷新会话列表"
            disabled={sessionsQuery.isFetching || busy}
            onPress={() => void sessionsQuery.refetch()}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 8,
              backgroundColor: theme.colors.surface1,
              borderWidth: 1,
              borderColor: theme.colors.border,
              opacity: sessionsQuery.isFetching ? 0.5 : 1,
            }}
          >
            <Icon name="RefreshCw" size={14} color={theme.colors.foregroundMuted} />
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: fsSm }}>刷新</Text>
          </Pressable>
        </View>

        {/* Secondary controls: clean CLI toggle + bulk purge archived */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: cleanCli }}
            onPress={() => setCleanCli((v) => !v)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingVertical: 4,
            }}
          >
            <Icon
              name={cleanCli ? "CheckSquare" : "Square"}
              size={16}
              color={cleanCli ? theme.colors.accent : theme.colors.foregroundMuted}
            />
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: fsSm }}>
              同时清理底层 CLI 会话文件
            </Text>
          </Pressable>

          {archivedSessions.length > 0 ? (
            confirmPurgeArchived ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => deleteMutation.mutate(archivedSessions.map(toTarget))}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 8,
                    backgroundColor: theme.colors.statusDanger,
                    opacity: busy ? 0.6 : 1,
                  }}
                >
                  <Text style={{ color: theme.colors.accentForeground, fontSize: fsSm, fontWeight: "600" }}>
                    {busy ? "删除中..." : `确认清空 ${archivedSessions.length} 个已归档`}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => setConfirmPurgeArchived(false)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 8,
                    backgroundColor: theme.colors.surface1,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                  }}
                >
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: fsSm }}>取消</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => {
                  setConfirmId(null);
                  setConfirmPurgeArchived(true);
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 8,
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: theme.colors.statusDanger,
                }}
              >
                <Icon name="Trash2" size={14} color={theme.colors.statusDanger} />
                <Text style={{ color: theme.colors.statusDanger, fontSize: fsSm, fontWeight: "500" }}>
                  清空已归档 ({archivedSessions.length})
                </Text>
              </Pressable>
            )
          ) : null}
        </View>
      </View>

      {/* Session list */}
      {sessionsQuery.isLoading ? (
        <Loading />
      ) : sessionsQuery.isError ? (
        <View style={{ padding: pad }}>
          <Text style={{ color: theme.colors.statusDanger, fontSize: fsBase }}>
            加载会话失败：{sessionsQuery.error instanceof Error ? sessionsQuery.error.message : "未知错误"}
          </Text>
        </View>
      ) : visibleSessions.length === 0 ? (
        <View style={{ padding: pad * 2, alignItems: "center" }}>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: fsBase }}>没有符合条件的会话</Text>
        </View>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: pad, gap: 8 }}>
          {visibleSessions.map((session) => {
            const isConfirming = confirmId === session.id;
            const isFocused = params.agentId === session.id;
            return (
              <View
                key={session.id}
                style={{
                  padding: layout.compact ? 12 : 14,
                  borderRadius: 10,
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: isConfirming
                    ? theme.colors.statusDanger
                    : isFocused
                      ? theme.colors.accent
                      : theme.colors.border,
                  flexDirection: layout.compact ? "column" : "row",
                  alignItems: layout.compact ? "stretch" : "center",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text
                      numberOfLines={1}
                      style={{
                        flexShrink: 1,
                        color: theme.colors.foreground,
                        fontSize: fsBase,
                        fontWeight: "500",
                      }}
                    >
                      {session.title}
                    </Text>
                    <View
                      style={{
                        paddingHorizontal: 6,
                        paddingVertical: 2,
                        borderRadius: 6,
                        backgroundColor: theme.colors.surface2,
                      }}
                    >
                      <Text
                        style={{
                          color: session.archived
                            ? theme.colors.foregroundMuted
                            : session.status === "running"
                              ? theme.colors.statusSuccess
                              : theme.colors.foreground,
                          fontSize: Math.max(10, fsSm - 1),
                        }}
                      >
                        {session.archived ? "已归档" : session.status === "running" ? "运行中" : "活跃"}
                      </Text>
                    </View>
                  </View>
                  <Text
                    numberOfLines={1}
                    style={{ color: theme.colors.foregroundMuted, fontSize: fsSm }}
                  >
                    {[session.provider, session.folder, formatTime(session.updatedAt), session.id.slice(0, 8)]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>

                {/* Action buttons */}
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 6 }}>
                  {isConfirming ? (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => deleteMutation.mutate([toTarget(session)])}
                        style={{
                          paddingHorizontal: 12,
                          paddingVertical: 7,
                          borderRadius: 8,
                          backgroundColor: theme.colors.statusDanger,
                          opacity: busy ? 0.6 : 1,
                        }}
                      >
                        <Text style={{ color: theme.colors.accentForeground, fontSize: fsSm, fontWeight: "600" }}>
                          {busy ? "删除中..." : "确认永久删除"}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => setConfirmId(null)}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 7,
                          borderRadius: 8,
                          backgroundColor: theme.colors.surface2,
                        }}
                      >
                        <Text style={{ color: theme.colors.foregroundMuted, fontSize: fsSm }}>取消</Text>
                      </Pressable>
                    </>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`删除会话 ${session.title}`}
                      disabled={busy}
                      onPress={() => {
                        setConfirmPurgeArchived(false);
                        setConfirmId(session.id);
                      }}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                        paddingHorizontal: 10,
                        paddingVertical: 7,
                        borderRadius: 8,
                        backgroundColor: theme.colors.surface2,
                      }}
                    >
                      <Icon name="Trash2" size={14} color={theme.colors.statusDanger} />
                      <Text style={{ color: theme.colors.statusDanger, fontSize: fsSm, fontWeight: "500" }}>
                        删除
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}
