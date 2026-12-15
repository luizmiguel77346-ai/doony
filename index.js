for (const [newsId, entry] of Object.entries(armoryNewsRes?.armorynews || {})) {
  const keyId = `armory_${newsId}`;
  if (raffle.processedNewsIds.includes(keyId)) continue;
  const ts = Number(entry.timestamp || 0);
  if (ts > maxTs) maxTs = ts;

  const clean = stripHtml(entry.news);
  const actor = parseNewsActor(entry.news);

  // Casa com: "Sir_Donavat deposited 1x Xanax" ou "Ryu_Shin_ deposited 200x Pepper Spray"
  const itemMatch = clean.match(
    /(?:deposited|donated|added|placed|put)\s+(\d+)\s*x?\s+(.+?)(?:\s+(?:into|to)\s+.+?'s\s+armory)?$/i
  );

  if (actor && itemMatch) {
    const qty = parseInt(itemMatch[1], 10);
    const itemName = itemMatch[2].trim();
    const unitPrice = await getMarketLowestPrice(null, itemName);
    const totalItemValue = unitPrice * qty;

    raffle.processedNewsIds.push(keyId);
    changed = true;

    if (totalItemValue > 0) {
      const { player, earnedPoints } = creditRaffleValue(
        raffle,
        actor.id,
        actor.name,
        totalItemValue
      );
      if (channel && botState === "running") {
        const rankInfo = convertRafRank(player.points);
        const statusTxt =
          earnedPoints > 0
            ? `earned **+${earnedPoints} raf point(s)**! (Total: **${player.points} pts** · ${rankInfo.badge} | Pending: **$${player.pendingCash.toLocaleString()}**)`
            : `accumulated **$${player.pendingCash.toLocaleString()} / $200,000** toward the next raf point! (Total: **${player.points} pts** · ${rankInfo.badge})`;
        await channel.send(
          await translateToEnglish(
            `📦 **Raffle (All Armory Deposit):** **${player.name} [${actor.id}]** deposited **${qty}x ${itemName}** (~$${totalItemValue.toLocaleString()}) and ${statusTxt}`
          )
        );
      }
    } else {
      console.log(`[Raffle Armory] Could not price "${itemName}" (qty ${qty}) for ${actor.name} [${actor.id}]`);
    }
  }
}
