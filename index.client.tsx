import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { DeleteComposerPill } from "./client/delete-pill";
import { SessionsScreen } from "./client/sessions-screen";

function DeleteSessionsItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
  return (
    <SidebarRow
      icon="Trash2"
      label="删除会话"
      active={currentScreen?.screenId === "sessions"}
      onPress={() => openScreen({ screenId: "sessions" })}
    />
  );
}

export default function contribute(client: PluginClientContext) {
  const stopScreen = client.addScreen({
    id: "sessions",
    title: "删除会话",
    Component: SessionsScreen,
  });

  const stopSidebar = client.addSidebarHeaderItem({
    id: "sessions",
    title: "删除会话",
    Component: DeleteSessionsItem,
  });

  const stopPill =
    typeof client.addComposerPillItem === "function"
      ? client.addComposerPillItem({
          id: "delete-session",
          title: "删除会话",
          Component: DeleteComposerPill,
        })
      : () => {};

  const stopCommand = client.addCommandCenterItem({
    id: "delete-current-session",
    title: "彻底删除当前会话",
    icon: "Trash2",
    keywords: ["delete", "remove", "purge", "session", "删除", "清理"],
    context: "agent",
    onSelect({ agent, openScreen }) {
      openScreen({ screenId: "sessions", params: { agentId: agent.id } });
    },
  });

  return () => {
    stopCommand();
    stopPill();
    stopSidebar();
    stopScreen();
  };
}
