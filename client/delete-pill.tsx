import {
  type PluginComposerPillItemProps,
  type PluginComposerPillPopoverProps,
  useAgent,
  usePaseo,
  useRpc,
} from "@getpaseo/plugin/client";
import { ComposerPill, Icon, useToast } from "@getpaseo/plugin/client/ui";
import { useMutation } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { deleteSessionsRpc } from "../shared/delete";

function DeleteConfirmPopover({
  targetAgentId,
  theme,
  close,
  openScreen,
}: PluginComposerPillPopoverProps & { targetAgentId: string }) {
  const paseo = usePaseo();
  const runDelete = useRpc(deleteSessionsRpc);
  const toast = useToast();
  const [cleanCli, setCleanCli] = useState(true);

  const title = useAgent(targetAgentId, (a) => a.title);
  const provider = useAgent(targetAgentId, (a) => a.provider);
  const cwd = useAgent(targetAgentId, (a) => a.cwd);

  const deleteMutation = useMutation({
    mutationFn: async () => {
      let sessionId: string | null = null;
      let resolvedProvider = provider;
      let resolvedCwd = cwd;
      try {
        const refreshed = await paseo.agents.ref(targetAgentId).refresh();
        const snap = refreshed?.agent;
        if (snap) {
          sessionId = snap.persistence?.sessionId ?? null;
          resolvedProvider = snap.provider;
          resolvedCwd = snap.cwd;
        }
      } catch {
        // Fallback to cached snapshot fields
      }
      return runDelete({
        items: [
          {
            id: targetAgentId,
            provider: resolvedProvider ?? undefined,
            cwd: resolvedCwd ?? undefined,
            sessionId,
          },
        ],
        cleanProviderFiles: cleanCli,
      });
    },
    onSuccess: (res) => {
      close();
      if (res.failed.length > 0) {
        toast.error(res.failed[0]?.error || "删除失败");
      } else {
        const extra =
          res.cleanedProviderFiles > 0 ? `（含 ${res.cleanedProviderFiles} 项 CLI 文件）` : "";
        toast.show(`已永久删除当前会话${extra}`, { variant: "success" });
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "删除失败");
    },
  });

  const fsSm = theme.fontSize?.sm ?? 12;
  const fsBase = theme.fontSize?.base ?? 14;
  const displayTitle = title?.trim() || targetAgentId.slice(0, 8);
  const busy = deleteMutation.isPending;

  return (
    <View style={{ padding: 16, gap: 14, backgroundColor: theme.colors.surface0 }}>
      <View style={{ gap: 4 }}>
        <Text style={{ color: theme.colors.foreground, fontSize: fsBase, fontWeight: "600" }}>
          永久删除当前会话？
        </Text>
        <Text
          numberOfLines={2}
          style={{ color: theme.colors.foregroundMuted, fontSize: fsSm }}
        >
          {displayTitle} · {targetAgentId.slice(0, 8)}
        </Text>
      </View>

      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: cleanCli }}
        disabled={busy}
        onPress={() => setCleanCli((v) => !v)}
        style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 2 }}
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

      <View style={{ gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => deleteMutation.mutate()}
          style={{
            paddingVertical: 10,
            borderRadius: 8,
            alignItems: "center",
            backgroundColor: theme.colors.statusDanger,
            opacity: busy ? 0.6 : 1,
          }}
        >
          <Text
            style={{
              color: theme.colors.accentForeground,
              fontSize: fsBase,
              fontWeight: "600",
            }}
          >
            {busy ? "删除中..." : "确认永久删除"}
          </Text>
        </Pressable>

        <View style={{ flexDirection: "row", gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => {
              close();
              openScreen({ screenId: "sessions" });
            }}
            style={{
              flex: 1,
              paddingVertical: 9,
              borderRadius: 8,
              alignItems: "center",
              backgroundColor: theme.colors.surface1,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <Text style={{ color: theme.colors.foreground, fontSize: fsSm }}>管理全部会话</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={close}
            style={{
              flex: 1,
              paddingVertical: 9,
              borderRadius: 8,
              alignItems: "center",
              backgroundColor: theme.colors.surface1,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: fsSm }}>取消</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

export function DeleteComposerPill({ agentId, openPopover }: PluginComposerPillItemProps) {
  const handlePress = useCallback(() => {
    function BoundPopover(props: PluginComposerPillPopoverProps) {
      return <DeleteConfirmPopover {...props} targetAgentId={props.agentId || agentId} />;
    }
    openPopover(BoundPopover);
  }, [agentId, openPopover]);

  return <ComposerPill icon="Trash2" label="删除" title="永久删除当前会话" onPress={handlePress} />;
}
