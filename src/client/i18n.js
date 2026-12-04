const messages = {
"Preview video":{"zh":"预览视频","ja":"動画をプレビュー"},
"Video preview supports MP4 and WebM only":{"zh":"视频预览仅支持 MP4 和 WebM","ja":"動画プレビューはMP4とWebMのみ対応しています"},
"Invalid video container":{"zh":"视频文件格式无效","ja":"動画のファイル形式が無効です"},
"Cannot preview this video. Download the original file.":{"zh":"无法预览此视频，请下载原文件观看","ja":"この動画はプレビューできません。元のファイルをダウンロードしてください"},
"Who can join":{"zh":"谁可以加入","ja":"参加できる人"},
"Anyone with room details":{"zh":"知道房间信息的任何人","ja":"ルーム情報を知っている人"},
"Approve join requests":{"zh":"申请后由管理员审批","ja":"参加申請を管理者が承認"},
"Invited identities only":{"zh":"仅限获邀身份","ja":"招待されたユーザーのみ"},
"This group requires an invitation":{"zh":"该群仅限邀请，请联系群主或管理员","ja":"このグループには招待が必要です。所有者または管理者に連絡してください"},
"Approved identities outside the group":{"zh":"不在群内的已批准身份","ja":"グループ外の承認済みユーザー"},
"Revoking requires approval again. Current and retained offline members must use member removal.":{"zh":"撤销后需重新审批。当前成员及保留中的离线成员请使用移除成员功能。","ja":"取り消すと再承認が必要です。現在のメンバーや保持中のオフラインメンバーにはメンバー削除を使用してください。"},
"Revoke approval":{"zh":"撤销加入资格","ja":"参加承認を取り消す"},
"Approval cannot be revoked":{"zh":"无法撤销该身份的加入资格","ja":"このユーザーの承認は取り消せません"},
"Identity is a member; use member removal":{"zh":"该身份已是群成员，请使用移除成员功能","ja":"すでにメンバーです。メンバー削除を使用してください"},
"Invite by chat address":{"zh":"按聊天地址邀请","ja":"チャットアドレスで招待"},
"Only this identity can join. Share the room details separately; no notification is sent.":{"zh":"仅指定身份获得加入资格。请另行分享房间信息；不会发送通知。","ja":"指定した本人だけに参加を許可します。ルーム情報は別途共有してください。通知は送信されません。"},
"Approve invitation":{"zh":"批准邀请","ja":"招待を承認"},
"Invitation approved":{"zh":"邀请已批准，请向对方分享房间信息","ja":"招待を承認しました。相手にルーム情報を共有してください"},
"Identity already approved":{"zh":"该身份已获得加入资格","ja":"このユーザーはすでに承認済みです"},
"Approval actions remaining":{"zh":"剩余审批操作次数","ja":"残りの承認操作回数"},
"Group policy verification failed":{"zh":"群规则验证失败，请重新连接","ja":"グループルールを検証できません。再接続してください"},
"Require approval for a new group":{"zh": "新建群时需要入群审批", "ja": "新しいグループで参加承認を必要にする"},
"Only applies when creating a group. Existing groups use their current policy.":{"zh": "仅在新建群时生效；已有群使用现有规则。", "ja": "作成時のみ適用されます。既存グループは現在の設定に従います。"},
"Require approval for new members":{"zh": "新成员加入需要审批", "ja": "新しいメンバーの参加に承認を必要にする"},
"Existing members stay approved. New applicants must retry joining after approval.":{"zh": "现有成员保留资格。新申请人获批后需重新加入。", "ja": "既存メンバーは承認済みのままです。申請者は承認後に再参加してください。"},
"Join requests":{"zh": "入群申请", "ja": "参加申請"},
"Approve join":{"zh": "批准加入", "ja": "参加を承認"},
"Decline join":{"zh": "拒绝申请", "ja": "申請を拒否"},
"Requests expire after 24 hours. Declined applicants must wait 10 minutes before trying again.":{"zh": "申请 24 小时后过期；被拒绝后需等 10 分钟再申请。", "ja": "申請は24時間で期限切れになります。拒否された場合は10分後に再申請できます。"},
"Check approval and rejoin":{"zh": "检查审批并重新加入", "ja": "承認を確認して再参加"},
"New members need approval":{"zh": "新成员需要获得批准", "ja": "新しいメンバーには承認が必要です"},
"Anyone with the room details can join":{"zh": "知道房间信息即可加入", "ja": "ルーム情報を知っている人は参加できます"},
"Waiting for group approval":{"zh": "正在等待入群审批", "ja": "グループへの参加承認待ち"},
"Join request declined; try again later":{"zh": "入群申请已被拒绝，请稍后重试", "ja": "参加申請が拒否されました。しばらくしてからお試しください"},
"Group request queue full":{"zh": "入群申请队列已满", "ja": "参加申請の待機件数が上限に達しました"},
"Group manager permission required":{"zh": "需要群主或管理员权限", "ja": "所有者または管理者の権限が必要です"},
"Group approval changed; refresh and retry":{"zh": "审批状态已改变，请刷新后重试", "ja": "承認状態が変更されました。再読み込みしてお試しください"},
"Group approval history limit reached":{"zh": "审批操作次数已达上限，请建立新群", "ja": "承認操作の上限に達しました。新しいグループを作成してください"},
"Only the group owner can change admission":{"zh": "只有群主可以更改入群规则", "ja": "参加ルールを変更できるのは所有者だけです"},
"Join request expired or unavailable":{"zh": "入群申请已过期或不可用", "ja": "参加申請が期限切れか利用できません"},
"Membership changed; refresh and retry":{"zh": "成员已改变，请刷新后重试", "ja": "メンバーが変更されました。再読み込みしてお試しください"},

"A private place for your people.":{"zh":"好好聊天，私密相伴。","ja":"大切な人と、安心して話そう。"},
"Welcome to KeyChat":{"zh":"欢迎来到 KeyChat","ja":"KeyChat へようこそ"},
"Group owner":{"zh": "群主", "ja": "グループ所有者"},
"Administrator":{"zh": "管理员", "ja": "管理者"},
"Member":{"zh": "成员", "ja": "メンバー"},
"Make administrator":{"zh": "设为管理员", "ja": "管理者にする"},
"Revoke administrator":{"zh": "撤销管理员", "ja": "管理者を解除"},
"Transfer ownership":{"zh": "转移群主", "ja": "所有権を譲渡"},
"You will become a regular member. Only the new owner can change group roles.":{"zh": "转移后你将成为普通成员，只有新群主可以调整群角色。", "ja": "譲渡後は通常のメンバーになります。役割を変更できるのは新しい所有者だけです。"},
"Only the group owner can change roles":{"zh": "只有群主可以更改角色", "ja": "役割を変更できるのは所有者だけです"},
"Group roles changed; refresh and retry":{"zh": "群角色已改变，请刷新后重试", "ja": "役割が変更されました。再読み込みしてお試しください"},
"Group role history limit reached":{"zh": "群角色变更已达上限，请建立新群", "ja": "役割変更の上限に達しました。新しいグループを作成してください"},
"Choose a current group member":{"zh": "请选择当前群成员", "ja": "現在のグループメンバーを選んでください"},
"Group administrator limit reached":{"zh": "管理员最多 8 人", "ja": "管理者は最大8人です"},

"Unfinished upload":{"zh": "未完成上传", "ja": "未完了のアップロード"},
"Resume with original file":{"zh": "选择原文件续传", "ja": "元ファイルを選んで再開"},
"Discard upload":{"zh": "放弃上传", "ja": "アップロードを破棄"},
"Saved vault required across reloads. Expires after 24h; discard does not extend or delete server ciphertext immediately.":{"zh": "刷新后续传需保存密钥库。24 小时到期，放弃不会延长期限或立即删除服务器密文。", "ja": "再読み込み後の再開には保管庫が必要です。24時間で期限切れになります。破棄しても期限は延長されず、サーバーの暗号文は即時削除されません。"},
"Invalid or expired upload":{"zh": "上传任务无效或已过期", "ja": "アップロードが無効、または期限切れです"},
"Choose the exact original file to resume":{"zh": "请选择完全相同的原文件续传", "ja": "再開するには同じ元ファイルを選択してください"},
"Invalid attachment part":{"zh": "附件分片无效", "ja": "添付の分割データが無効です"},
"Attachment part authentication failed":{"zh": "附件分片完整性验证失败", "ja": "添付の分割データの認証に失敗しました"},
"Invalid attachment manifest":{"zh": "附件清单无效", "ja": "添付のマニフェストが無効です"},

"Edit or retract":{"zh": "编辑或撤回", "ja": "編集または取り消し"},
"Message retracted":{"zh": "消息已撤回", "ja": "メッセージは取り消されました"},
"Edited":{"zh": "已编辑", "ja": "編集済み"},
"Save edit":{"zh": "保存编辑", "ja": "編集を保存"},
"Retract message":{"zh": "撤回消息", "ja": "メッセージを取り消す"},
"Changes affect updated clients only. Retraction cannot erase screenshots, exports or copies already saved by others.":{"zh": "仅更新后的客户端会应用这些更改。撤回无法删除截图、导出或对方已保存的副本。", "ja": "更新済みクライアントだけに反映されます。スクリーンショット、書き出し、保存済みのコピーは削除できません。"},

"Older messages":{"zh": "更早的消息", "ja": "以前のメッセージ"},
"Newer messages":{"zh": "较新的消息", "ja": "新しいメッセージ"},
"Latest messages":{"zh": "最新消息", "ja": "最新メッセージ"},
"Requires a saved vault. Independent of server offline delivery. Up to 2,000 messages per conversation, displayed in pages of 100.":{"zh": "需要保存本地密钥库，与服务器离线投递独立。每个会话最多 2,000 条消息，每页显示 100 条。", "ja": "保存済み保管庫が必要です。サーバーのオフライン配信とは別です。会話ごとに最大2,000件、100件ずつ表示します。"},

"Address book":{"zh": "通讯录", "ja": "連絡先"},
"Contacts are local and separate from chats. A saved vault keeps them encrypted. Removing a contact does not block invitations or delete messages.":{"zh": "联系人仅保存在本机，与聊天会话独立。保存密钥库后会加密持久保存。移除联系人不会屏蔽邀请或删除消息。", "ja": "連絡先は端末内でチャットと別に保存します。保管庫があれば暗号化して保持します。削除しても招待はブロックせず、メッセージも消しません。"},
"My invitation QR":{"zh": "我的邀请二维码", "ja": "自分の招待QR"},
"Chat address or invitation link":{"zh": "聊天地址或邀请链接", "ja": "チャットアドレスまたは招待リンク"},
"Local contact name":{"zh": "本地联系人名称", "ja": "端末内の連絡先名"},
"Save contact":{"zh": "保存联系人", "ja": "連絡先を保存"},
"Find a contact":{"zh": "搜索联系人", "ja": "連絡先を検索"},
"Edit contact":{"zh": "编辑联系人", "ja": "連絡先を編集"},
"Message contact":{"zh": "发起聊天", "ja": "チャットを開始"},
"Remove contact":{"zh": "移除联系人", "ja": "連絡先を削除"},
"Copy invitation link":{"zh": "复制邀请链接", "ja": "招待リンクをコピー"},
"This shares your public chat address, never your private key. Verify safety numbers after connecting.":{"zh": "仅分享公开聊天地址，不包含私钥。建立连接后请核对安全码。", "ja": "公開チャットアドレスだけを共有し、秘密鍵は含みません。接続後に安全番号を確認してください。"},
"Choose another person":{"zh": "请选择其他人", "ja": "別の相手を選択してください"},
"Invalid address book":{"zh": "通讯录格式无效或超过 500 人", "ja": "連絡先が無効、または500件を超えています"},
"Duplicate contact":{"zh": "联系人重复", "ja": "連絡先が重複しています"},
"Invalid contact address":{"zh": "联系人地址或邀请链接无效", "ja": "連絡先アドレスまたは招待リンクが無効です"},

"Encrypted history backup":{"zh": "加密历史备份", "ja": "暗号化履歴バックアップ"},
"Exports retained history only. No identity key, live sessions, pending sends or attachment contents. Keep your identity key separately.":{"zh": "仅导出保留的历史。不包含身份私钥、活动会话、待发消息或附件内容，请另行备份身份私钥。", "ja": "保存中の履歴のみを書き出します。秘密鍵、進行中のセッション、送信待ち、添付本体は含みません。秘密鍵は別に保管してください。"},
"Backup password or recovery code":{"zh": "备份口令或恢复码", "ja": "バックアップのパスワードまたは復元コード"},
"Generate recovery code":{"zh": "生成恢复码", "ja": "復元コードを生成"},
"Keep this password or code separately. It cannot be recovered. Imports remain read-only until deleted, without changing live sessions.":{"zh": "请另行保管口令或恢复码，无法找回。导入历史保持只读并保存至你删除，不改变活动会话。", "ja": "パスワードやコードを別に保管してください。再発行できません。読み込んだ履歴は削除するまで読み取り専用で保存し、現在のセッションを変更しません。"},
"Export encrypted history":{"zh": "导出加密历史", "ja": "暗号化履歴を書き出す"},
"Choose history backup":{"zh": "选择历史备份", "ja": "履歴バックアップを選択"},
"Import read-only history":{"zh": "导入只读历史", "ja": "読み取り専用の履歴を読み込む"},
"Imported archives are not new verified messages. Maximum 3 archives; sign in with the original identity and save a local vault first.":{"zh": "导入档案不是新验证的消息。最多保存 3 份；请先用原身份登录并保存本地密钥库。", "ja": "読み込んだ履歴は新たに検証されたメッセージではありません。最大3件。元のIDでログインし、ローカル保管庫を保存してください。"},
"Delete imported archive":{"zh": "删除导入档案", "ja": "読み込んだ履歴を削除"},
"Show more messages":{"zh": "显示更多消息", "ja": "さらに表示"},
"Attachment reference only":{"zh": "仅附件引用", "ja": "添付の参照のみ"},
"History backup is too large":{"zh": "历史备份过大", "ja": "履歴バックアップが大きすぎます"},
"Delete an imported archive before adding another":{"zh": "请先删除一份导入档案", "ja": "別の履歴を追加する前に既存の履歴を削除してください"},
"History imported as a read-only archive":{"zh": "历史已作为只读档案导入", "ja": "履歴を読み取り専用で保存しました"},
"Invalid backup identity":{"zh": "备份身份无效", "ja": "バックアップのIDが無効です"},
"Invalid history backup":{"zh": "历史备份格式无效", "ja": "履歴バックアップが無効です"},
"Backup password must have at least 12 characters":{"zh": "备份口令至少 12 位", "ja": "バックアップのパスワードは12文字以上必要です"},
"Backup password is wrong or file was modified":{"zh": "备份口令错误或文件被修改", "ja": "パスワードが違うかファイルが変更されています"},
"Sign in with the original identity to import this backup":{"zh": "请使用原身份登录后导入", "ja": "元のIDでログインしてから読み込んでください"},

"Remove metadata from PNG/JPEG before sending":{"zh": "发送 PNG/JPEG 前移除元数据", "ja": "PNG/JPEG の送信前にメタデータを削除"},
"Re-encodes images up to 4096 pixels per side and uses a generic filename. JPEG quality may change. Visible text is not removed.":{"zh": "重新编码每边不超过 4096 像素的图片并使用通用文件名。JPEG 画质可能变化，不会移除画面中的文字。", "ja": "各辺4096ピクセル以下の画像を再エンコードし、一般的なファイル名を使用します。JPEG の画質が変わる場合があります。画像内の文字は削除しません。"},
"Image cleanup failed":{"zh": "图片元数据清理失败", "ja": "画像メタデータの削除に失敗しました"},

"Record voice message":{"zh": "录制语音消息", "ja": "音声メッセージを録音"},
"Stop recording":{"zh": "停止录音", "ja": "録音を停止"},
"Send voice message":{"zh": "发送语音消息", "ja": "音声メッセージを送信"},
"Voice message":{"zh": "语音消息", "ja": "音声メッセージ"},
"Play voice message":{"zh": "播放语音消息", "ja": "音声メッセージを再生"},
"Up to 2 minutes. Review before sending. Closing or locking discards the recording.":{"zh": "最长 2 分钟，发送前可试听。关闭或锁定将丢弃录音。", "ja": "最大2分。送信前に確認できます。閉じるかロックすると録音を破棄します。"},
"Requesting microphone":{"zh": "正在请求麦克风", "ja": "マイクへのアクセスを要求中"},
"Recording voice":{"zh": "正在录音", "ja": "録音中"},
"Preparing voice preview":{"zh": "正在准备试听", "ja": "プレビューを準備中"},
"Review before sending":{"zh": "请试听后发送", "ja": "確認してから送信してください"},
"Finish the call before recording":{"zh": "请先结束通话再录音", "ja": "録音する前に通話を終了してください"},
"Voice recording is unavailable":{"zh": "当前浏览器不支持语音录制", "ja": "このブラウザーでは録音を利用できません"},
"Voice recording is too large":{"zh": "录音文件过大", "ja": "録音ファイルが大きすぎます"},
"Voice recording failed":{"zh": "录音失败", "ja": "録音に失敗しました"},
"Voice recording is empty":{"zh": "录音为空，请重试", "ja": "録音が空です。やり直してください"},
"Unsupported voice recording":{"zh": "不支持的语音格式", "ja": "対応していない音声形式です"},

"Speaker":{"zh": "扬声器", "ja": "スピーカー"},
"Relay connection":{"zh": "中继连接", "ja": "リレー接続"},
"Direct connection":{"zh": "直连", "ja": "直接接続"},
"Connection details pending":{"zh": "正在获取连接信息", "ja": "接続情報を取得中"},
"Round trip":{"zh": "往返延迟", "ja": "往復遅延"},
"Packet loss":{"zh": "累计丢包率", "ja": "累積パケット損失率"},
"Jitter":{"zh": "抖动", "ja": "ジッター"},

"Share screen":{"zh": "共享屏幕", "ja": "画面を共有"},
"Stop sharing":{"zh": "停止共享", "ja": "共有を停止"},
"Choose devices":{"zh": "选择设备", "ja": "デバイスを選択"},
"Microphone":{"zh": "麦克风", "ja": "マイク"},
"Camera":{"zh": "摄像头", "ja": "カメラ"},
"Your selected screen is visible to the other person. System audio is not shared.":{"zh": "对方可以看到你选择的屏幕，不共享系统声音。", "ja": "選択した画面が相手に表示されます。システム音声は共有しません。"},
"Start a video call to share your screen":{"zh": "请在视频通话中共享屏幕", "ja": "画面共有にはビデオ通話を開始してください"},
"Screen sharing is unavailable in this browser":{"zh": "当前浏览器不支持屏幕共享", "ja": "このブラウザーでは画面共有を利用できません"},
"Screen sharing ended":{"zh": "屏幕共享已结束", "ja": "画面共有が終了しました"},
"This call has no matching media track":{"zh": "此通话没有对应的媒体轨道", "ja": "この通話に該当するメディアがありません"},
"Media device unavailable":{"zh": "媒体设备不可用", "ja": "メディアデバイスを利用できません"},

"Uploading encrypted attachment":{"zh": "正在上传加密附件", "ja": "暗号化した添付をアップロード中"},
"Downloading encrypted attachment":{"zh": "正在下载加密附件", "ja": "暗号化した添付をダウンロード中"},
"Decrypting attachment":{"zh": "正在解密附件", "ja": "添付を復号中"},
"Sending attachment":{"zh": "正在发送附件消息", "ja": "添付メッセージを送信中"},
"Cancel transfer":{"zh": "取消传输", "ja": "転送をキャンセル"},
"Preview image":{"zh": "预览图片", "ja": "画像をプレビュー"},
"Decrypted on this device. Preview closes when you lock KeyChat.":{"zh": "已在本机解密，锁定 KeyChat 时会关闭预览。", "ja": "この端末で復号しました。KeyChat をロックするとプレビューを閉じます。"},
"Finish or cancel the current transfer first":{"zh": "请先完成或取消当前传输", "ja": "現在の転送を完了するかキャンセルしてください"},
"Image preview supports static PNG and JPEG only":{"zh": "图片预览仅支持静态 PNG 和 JPEG", "ja": "プレビューは静止 PNG と JPEG のみ対応しています"},
"Image too large to preview":{"zh": "图片尺寸过大，请下载查看", "ja": "画像が大きすぎます。ダウンロードして確認してください"},
"Invalid image":{"zh": "图片无法预览", "ja": "画像を表示できません"},
"Attachment authentication failed":{"zh": "附件完整性验证失败", "ja": "添付の認証に失敗しました"},
"Invalid attachment":{"zh": "附件格式无效", "ja": "添付が無効です"},
"Invalid attachment size":{"zh": "附件大小无效", "ja": "添付のサイズが無効です"},
"Invalid attachment length":{"zh": "附件长度校验失败", "ja": "添付の長さが無効です"},
"Attachment transfer timed out":{"zh": "附件传输超时", "ja": "添付の転送がタイムアウトしました"},
"Attachment upload failed":{"zh": "附件上传失败", "ja": "添付のアップロードに失敗しました"},
"Attachment download failed":{"zh": "附件下载失败", "ja": "添付のダウンロードに失敗しました"},
"Attachment expired":{"zh": "附件已过期", "ja": "添付の期限が切れました"},
"Attachment expired or unavailable":{"zh": "附件已过期或不可用", "ja": "添付の期限切れ、または利用できません"},

"Active chats":{"zh": "当前会话", "ja": "通常の会話"},
"Archived":{"zh": "已归档", "ja": "アーカイブ"},
"Archive conversation":{"zh": "归档此会话", "ja": "会話をアーカイブ"},
"Archived chats stay connected and can receive messages. Find them in Archived and uncheck this option to restore. History, drafts, pending messages and AI permissions are unchanged.":{"zh": "归档后仍保持连接并接收消息。在“已归档”中打开会话并取消勾选即可恢复。历史、草稿、待发消息和 AI 权限不变。", "ja": "アーカイブ後も接続と受信を続けます。「アーカイブ」から会話を開き、この設定を解除すると戻せます。履歴・下書き・送信待ち・AIの権限は変わりません。"},

"Auto-lock after inactivity":{"zh": "闲置后自动锁定", "ja": "操作がない場合に自動ロック"},
"Off":{"zh": "关闭", "ja": "オフ"},
"1 minute":{"zh": "1 分钟", "ja": "1分"},
"5 minutes":{"zh": "5 分钟", "ja": "5分"},
"30 minutes":{"zh": "30 分钟", "ja": "30分"},
"Requires a saved vault. Locking ends calls and AI access. Incoming messages and AI activity do not reset the timer. Suspended browsers check again when resumed.":{"zh": "需先保存本地密钥库。锁定会结束通话和 AI 访问。收到消息或 AI 操作不会重置计时；浏览器被挂起时会在恢复后再次检查。", "ja": "保存済みの保管庫が必要です。ロック時に通話とAIアクセスを終了します。受信やAI操作ではタイマーを延長しません。ブラウザーが停止していた場合は再開時に確認します。"},

"Invitation not delivered; the recipient may be offline or not accepting invitations":{"zh":"邀请未送达，对方可能离线或暂不接受邀请","ja":"招待は届いていません。相手がオフラインか、招待を受け付けていない可能性があります。"},
"People and invitations":{"zh": "联系人与邀请", "ja": "相手と招待"},
"Who can invite me":{"zh": "谁可以邀请我", "ja": "招待を許可する相手"},
"Anyone":{"zh": "任何人", "ja": "誰でも"},
"Existing private conversations only":{"zh": "仅已有私聊对象", "ja": "既存の個別会話の相手のみ"},
"Nobody":{"zh": "不接受邀请", "ja": "招待を受け取らない"},
"Block a chat address":{"zh": "屏蔽聊天地址", "ja": "チャットアドレスをブロック"},
"Block person":{"zh": "拉黑此人", "ja": "相手をブロック"},
"Unblock":{"zh": "解除拉黑", "ja": "ブロック解除"},
"Person blocked":{"zh": "已拉黑此人", "ja": "ブロック済み"},
"Unblock this person before messaging":{"zh": "请先解除拉黑再发送消息", "ja": "送信するにはブロックを解除してください"},
"Invalid chat address":{"zh": "聊天地址无效", "ja": "チャットアドレスが無効です"},
"The server stores these address lists to filter invitations and push, even while you are offline. New private conversations you start are added to the allowed list.":{"zh": "服务器保存这些地址列表，以便在离线时也过滤邀请和推送。你主动建立的新私聊会加入允许列表。", "ja": "オフライン中も招待とプッシュを制御するため、サーバーにアドレスリストを保存します。自分から始めた新しい個別会話は許可リストに追加されます。"},
"Blocks new private messages, calls and invitations. Existing history remains. Shared groups are unaffected. Unblocking does not restore hidden messages or automatically retry pending sends.":{"zh": "屏蔽新的私聊消息、来电和邀请，保留已有历史。不影响共同群聊。解除拉黑不会恢复已屏蔽消息，也不会自动重试待发消息。", "ja": "新しい個別メッセージ、着信、招待をブロックします。既存履歴と共通グループは変わりません。解除しても非表示のメッセージの復元や送信待ちの自動再試行は行いません。"},

"Conversation settings":{"zh": "会话设置", "ja": "会話の設定"},
"Pin conversation":{"zh": "置顶会话", "ja": "会話を固定"},
"Pinned":{"zh": "已置顶", "ja": "固定済み"},
"Muted":{"zh": "已免打扰", "ja": "通知オフ"},
"Mute message alerts":{"zh": "消息免打扰", "ja": "メッセージ通知をオフ"},
"Share typing status":{"zh": "向对方显示正在输入", "ja": "入力中の状態を共有"},
"Send device receipts":{"zh": "发送设备收件回执", "ja": "端末の受信確認を送信"},
"Hides unread badges, mention alerts and page-title alerts for this conversation. Calls and invitation push notifications are unchanged.":{"zh": "隐藏此会话的未读角标、提及提示和页面标题提醒；不影响来电及邀请推送。", "ja": "この会話の未読バッジ、メンション通知、ページタイトル通知を非表示にします。着信と招待プッシュ通知は変わりません。"},
"Device receipts do not mean read. Disabling them keeps server delivery acknowledgements working and does not hide connection metadata.":{"zh": "设备收件不代表已读。关闭后服务器投递确认仍然工作，也不会隐藏连接元数据。", "ja": "端末の受信は既読を意味しません。無効にしてもサーバーへの配信確認は継続し、接続メタデータは隠れません。"},
"Preferences are encrypted with your saved vault. Without a saved vault, they last only for this session.":{"zh": "已保存密钥库时，偏好会加密保存；未保存密钥库时，仅在本次登录有效。", "ja": "保存済みの保管庫がある場合、設定を暗号化して保存します。ない場合はこのセッションのみ有効です。"},

"Connecting call…":{"zh": "正在连接通话…", "ja": "通話に接続中…"},
"Call connected":{"zh": "通话已连接", "ja": "通話接続済み"},
"Reconnecting call…":{"zh": "正在重新连接…", "ja": "再接続中…"},
"Call failed. Check network or TURN configuration.":{"zh": "通话连接失败，请检查网络或中继配置。", "ja": "通話に接続できません。ネットワークまたはリレー設定を確認してください。"},
"Relay unavailable; some networks may not connect":{"zh": "中继未配置，部分网络可能无法接通", "ja": "リレー未設定のため、一部のネットワークでは接続できません"},
"Mute microphone":{"zh": "关闭麦克风", "ja": "マイクをミュート"},
"Unmute microphone":{"zh": "开启麦克风", "ja": "ミュートを解除"},
"Toggle camera":{"zh": "切换摄像头开关", "ja": "カメラのオン・オフ"},
"Reconnect call":{"zh": "重新连接", "ja": "再接続"},

"Run npm run ai:bridge on this computer. The browser must stay open and unlocked. Your assistant can see the plaintext you authorize; cloud assistants may send it to their provider.":{"zh": "先在本机运行 npm run ai:bridge。浏览器需保持打开并解锁。助手可以读取你授权的明文；云端助手可能将其发送给模型服务商。", "ja": "このPCで npm run ai:bridge を実行してください。ブラウザーを開いてロック解除したままにします。許可した平文をAIが読み取り、クラウドAIは提供元に送信する場合があります。"},
"Allowed conversations":{"zh": "允许访问的会话", "ja": "許可する会話"},
"Read messages and receive events":{"zh": "读取消息并接收事件", "ja": "メッセージとイベントを読む"},
"Create drafts":{"zh": "创建草稿", "ja": "下書きを作成"},
"Send messages without asking each time":{"zh": "允许直接发送，无需逐条确认", "ja": "毎回の確認なしで送信を許可"},
"Authorization duration":{"zh": "授权有效期", "ja": "許可の有効期間"},
"15 minutes":{"zh": "15 分钟", "ja": "15分"},
"1 hour":{"zh": "1 小时", "ja": "1時間"},
"Local bridge port":{"zh": "本机桥接端口", "ja": "ローカル接続ポート"},
"Browser pairing code":{"zh": "浏览器配对码", "ja": "ブラウザーペアリングコード"},
"Authorize and connect":{"zh": "授权并连接", "ja": "許可して接続"},
"Revoke AI access":{"zh": "撤销 AI 授权", "ja": "AIの許可を取り消す"},
"No key export, file-system access or automatic camera access is exposed.":{"zh": "不提供密钥导出、文件系统访问或自动开启摄像头的接口。", "ja": "鍵のエクスポート、ファイルシステムやカメラの自動操作は公開しません。"},
"AI connected":{"zh": "AI 已连接", "ja": "AI接続済み"},
"AI disconnected":{"zh": "AI 未连接", "ja": "AI未接続"},

"Queued":{"zh": "排队中", "ja": "送信待ち"},
"Relay accepted":{"zh": "中继已接收", "ja": "中継サーバー受信済み"},
"Received by a device":{"zh": "对方设备已接收", "ja": "相手の端末に配信済み"},
"Retry":{"zh": "重试", "ja": "再試行"},
"Reply":{"zh": "回复", "ja": "返信"},
"Original message unavailable":{"zh": "原消息不可用", "ja": "元のメッセージは利用できません"},
"Search local messages":{"zh": "搜索本机消息", "ja": "端末内のメッセージを検索"},
"Local history":{"zh": "本地历史", "ja": "端末内の履歴"},
"Save encrypted history on this device":{"zh": "在本机保存加密历史", "ja": "この端末に暗号化した履歴を保存"},
"Requires a saved vault. Independent of server offline delivery. Up to 2,000 messages per conversation; search and display show the latest 100 matches.":{"zh": "需要已保存的密钥库，与服务器离线投递独立。每个会话最多保存 2,000 条，搜索和显示最近 100 条匹配消息。", "ja": "保存済みの鍵保管庫が必要です。サーバーのオフライン配信とは別です。会話ごとに最大2,000件保存し、直近100件の一致結果を表示します。"},
"Retention":{"zh": "保留时间", "ja": "保存期間"},
"1 day":{"zh": "1 天", "ja": "1日"},
"7 days":{"zh": "7 天", "ja": "7日"},
"30 days":{"zh": "30 天", "ja": "30日"},
"Clear local messages":{"zh": "清除本地消息", "ja": "端末内メッセージを削除"},
"Save a local vault first":{"zh": "请先保存本地加密密钥库", "ja": "先に鍵保管庫を保存してください"},
"Public listings expire after 90 days; save again to renew. Released usernames are reserved for you for 30 days.":{"zh":"公开资料在 90 天后到期，再次保存即可续期。停用或更换的用户名为你保留 30 天。","ja":"公開情報は90日で期限切れになります。再保存で更新できます。変更・停止した名前は30日間保護されます。"},
"Public username":{"zh": "公开用户名", "ja": "公開ユーザー名"},
"AI access":{"zh": "AI 接入", "ja": "AI連携"},
"Username search is optional and off by default.":{"zh": "用户名搜索自愿开启，默认关闭。", "ja": "ユーザー名検索は任意で、初期設定はオフです。"},
"Let others find me by username":{"zh": "允许别人通过用户名找到我", "ja": "ユーザー名での検索を許可する"},
"Your username, display name and chat address become public. Turning this off removes search results, not copies others saved.":{"zh": "用户名、显示昵称和聊天地址将公开。关闭后移除搜索结果，但无法删除他人已保存的副本。", "ja": "ユーザー名・表示名・チャットアドレスが公開されます。無効にすると検索結果から消えますが、他人が保存したコピーは削除できません。"},
"Unique username":{"zh": "唯一用户名", "ja": "固有のユーザー名"},
"3–32 letters, numbers or underscores. Start with a letter. Names are case-insensitive.":{"zh": "3–32 位英文字母、数字或下划线，以字母开头，不区分大小写。", "ja": "英字で始まる3〜32文字の英数字・アンダースコア。大文字小文字は区別しません。"},
"Display name":{"zh": "显示昵称", "ja": "表示名"},
"Save profile":{"zh": "保存资料", "ja": "プロフィールを保存"},
"Search username":{"zh": "搜索用户名", "ja": "ユーザー名を検索"},
"Add and invite":{"zh": "添加并邀请", "ja": "追加して招待"},
"Invalid username":{"zh": "用户名格式无效", "ja": "ユーザー名が無効です"},
"Username not found":{"zh": "没有找到该用户名", "ja": "ユーザー名が見つかりません"},
"Username unavailable":{"zh": "用户名不可用", "ja": "ユーザー名は使用できません"},
"Invalid username or profile":{"zh": "用户名或资料格式无效", "ja": "ユーザー名またはプロフィールが無効です"},
"Public profile saved":{"zh": "公开资料已保存", "ja": "公開プロフィールを保存しました"},
"Username search disabled":{"zh": "用户名搜索已关闭", "ja": "ユーザー名検索を無効にしました"},
"Invalid profile signature":{"zh": "资料签名验证失败", "ja": "プロフィールの署名が無効です"},
"Outbox full":{"zh": "发件箱已满", "ja": "送信待ちが上限に達しました"},
"Save a local vault to queue messages while disconnected":{"zh": "请保存本地密钥库，以便断网时排队发送", "ja": "オフライン送信待ちには鍵保管庫の保存が必要です"},
"Messaging paused":{"zh": "消息收发已暂停", "ja": "メッセージ送受信を停止しました"},
"Local storage failed; messaging paused. Unlock again after fixing storage.":{"zh": "本地保存失败，消息收发已暂停。修复存储后请重新解锁。", "ja": "端末への保存に失敗し、送受信を停止しました。ストレージを確認して再度ロック解除してください。"},

  "Not delivered": {"zh":"未送达","ja":"未送信"},
  "A little closer. A lot more private.": {
    "zh": "距离更近一点，隐私更多一点。",
    "ja": "もっと近くに。もっとプライベートに。"
  },
  "Good conversations deserve a private place.": {
    "zh": "好的对话，值得一个私密的空间。",
    "ja": "大切な会話に、プライベートな場所を。"
  },
  "Your identity. Your keys. Your people.": {
    "zh": "你的身份、你的密钥、你在乎的人。",
    "ja": "あなたのID。あなたの鍵。大切な人たち。"
  },
  "Just between us.": {
    "zh": "只在你我之间。",
    "ja": "ここだけの話。"
  },
  "Built for conversations, not data collection.": {
    "zh": "让对话回归对话。",
    "ja": "会話のための、あなたの場所。"
  },
  "YOUR PRIVATE SPACE": {
    "zh": "你的私密空间",
    "ja": "あなたのプライベート空間"
  },
  "Make yourself at home.": {
    "zh": "欢迎来到你的空间。",
    "ja": "あなたらしく、くつろいで。"
  },
  "Sign in with a dedicated chat key. It never leaves this device.": {
    "zh": "使用专用聊天私钥登录，私钥始终留在本机。",
    "ja": "専用のチャット鍵でログイン。秘密鍵は端末の外に出ません。"
  },
  "Chat private key": {
    "zh": "聊天私钥",
    "ja": "チャットの秘密鍵"
  },
  "Show": {
    "zh": "显示",
    "ja": "表示"
  },
  "Create a new identity": {
    "zh": "生成新身份",
    "ja": "新しいIDを作成"
  },
  "Use MetaMask": {
    "zh": "使用 MetaMask",
    "ja": "MetaMask を使用"
  },
  "Protect this identity": {
    "zh": "身份保护方式",
    "ja": "IDの保護方法"
  },
  "This session only": {
    "zh": "仅在本次会话使用",
    "ja": "今回のセッションのみ"
  },
  "Encrypt with a local password": {
    "zh": "使用本地口令加密保存",
    "ja": "ローカルパスワードで暗号化"
  },
  "Encrypt with Passkey / biometrics": {
    "zh": "使用 Passkey／生物识别加密",
    "ja": "パスキー／生体認証で暗号化"
  },
  "Local password · 12+ characters": {
    "zh": "本地口令 · 至少 12 位",
    "ja": "ローカルパスワード · 12文字以上"
  },
  "For password protection or unlocking": {
    "zh": "用于加密保存或解锁",
    "ja": "暗号化・ロック解除用"
  },
  "Enter KeyChat": {
    "zh": "进入 KeyChat",
    "ja": "KeyChat を開く"
  },
  "Migrate old plaintext key": {
    "zh": "迁移旧版明文私钥",
    "ja": "旧形式の平文鍵を移行"
  },
  "Forget saved identity": {
    "zh": "删除已保存的身份",
    "ja": "保存したIDを削除"
  },
  "Keep a backup. A lost key cannot be recovered. Never paste a funded wallet key.": {
    "zh": "请备份私钥，遗失后无法找回。不要输入存有资产的钱包私钥。",
    "ja": "秘密鍵をバックアップしてください。紛失すると復元できません。資産のあるウォレットの鍵は入力しないでください。"
  },
  "Private by default. Offline delivery is always your choice.": {
    "zh": "默认保护隐私，离线投递由你选择。",
    "ja": "プライバシーが標準。オフライン配信はあなたが選択。"
  },
  "Conversations": {
    "zh": "会话",
    "ja": "チャット"
  },
  "New private chat": {
    "zh": "新建私聊",
    "ja": "新しい個人チャット"
  },
  "New room": {
    "zh": "新建房间",
    "ja": "新しいルーム"
  },
  "Settings": {
    "zh": "设置",
    "ja": "設定"
  },
  "Find a conversation": {
    "zh": "搜索会话",
    "ja": "チャットを検索"
  },
  "YOUR PEOPLE": {
    "zh": "你的会话",
    "ja": "あなたのつながり"
  },
  "Private by design": {
    "zh": "为隐私而设计",
    "ja": "プライバシーを大切に"
  },
  "Keys stay with you": {
    "zh": "密钥始终由你保管",
    "ja": "鍵はあなたの手元に"
  },
  "A SPACE FOR YOUR PEOPLE": {
    "zh": "与在乎的人，安心聊聊",
    "ja": "大切な人たちとの場所"
  },
  "Say something only they can hear.": {
    "zh": "说些只有彼此知道的话。",
    "ja": "あの人だけに届く言葉を。"
  },
  "Start a private chat or bring everyone together in a room.": {
    "zh": "发起私聊，或建个房间让大家相聚。",
    "ja": "個人チャットを始めるか、ルームにみんなを招待しましょう。"
  },
  "Encrypted": {
    "zh": "端到端加密",
    "ja": "暗号化"
  },
  "Forward secrecy": {
    "zh": "前向保密",
    "ja": "前方秘匿性"
  },
  "No account required": {
    "zh": "无需注册账号",
    "ja": "アカウント登録不要"
  },
  "Voice call": {
    "zh": "语音通话",
    "ja": "音声通話"
  },
  "Video call": {
    "zh": "视频通话",
    "ja": "ビデオ通話"
  },
  "Verify safety code": {
    "zh": "核对安全码",
    "ja": "安全コードを確認"
  },
  "Members": {
    "zh": "成员",
    "ja": "メンバー"
  },
  "Leave conversation": {
    "zh": "离开会话",
    "ja": "チャットを退出"
  },
  "Only the intended participants can read messages.": {
    "zh": "消息仅供会话参与者读取。",
    "ja": "会話の参加者だけがメッセージを読めます。"
  },
  "Nickname": {
    "zh": "备注昵称",
    "ja": "ニックネーム"
  },
  "Invite again": {
    "zh": "再次邀请",
    "ja": "再招待"
  },
  "Write a message…": {
    "zh": "输入消息…",
    "ja": "メッセージを入力…"
  },
  "Emoji": {
    "zh": "表情",
    "ja": "絵文字"
  },
  "Encrypted attachment": {
    "zh": "加密附件",
    "ja": "暗号化ファイル"
  },
  "Mention": {
    "zh": "提醒成员",
    "ja": "メンション"
  },
  "Enter to send · Shift + Enter for a new line": {
    "zh": "Enter 发送 · Shift + Enter 换行",
    "ja": "Enterで送信 · Shift + Enterで改行"
  },
  "Send": {
    "zh": "发送",
    "ja": "送信"
  },
  "Bring your people together": {
    "zh": "让大家相聚",
    "ja": "みんなをひとつの場所に"
  },
  "Room name": {
    "zh": "房间名",
    "ja": "ルーム名"
  },
  "Room password · 12+ characters": {
    "zh": "房间密码 · 至少 12 位",
    "ja": "ルームのパスワード · 12文字以上"
  },
  "Leave blank for a public room. Anyone who knows its name can join.": {
    "zh": "留空即为公开房间，知道房间名的人都能加入。",
    "ja": "空欄なら公開ルームです。名前を知る人は誰でも参加できます。"
  },
  "Keep encrypted offline messages for 24 hours": {
    "zh": "保存离线密文消息 24 小时",
    "ja": "オフラインの暗号化メッセージを24時間保存"
  },
  "All participants must choose the same delivery mode. A local vault is required for offline delivery.": {
    "zh": "所有参与者需选择相同投递模式；离线投递需要先加密保存身份。",
    "ja": "全員が同じ配信モードを選択してください。オフライン配信にはローカル保管庫が必要です。"
  },
  "Member limit": {
    "zh": "成员人数上限",
    "ja": "メンバーの上限"
  },
  "Create or join room": {
    "zh": "创建或加入房间",
    "ja": "作成または参加"
  },
  "A conversation for two": {
    "zh": "两个人的对话",
    "ja": "ふたりだけの会話"
  },
  "Chat address or ENS name": {
    "zh": "聊天地址或 ENS 名称",
    "ja": "チャットアドレスまたはENS名"
  },
  "Use the dedicated KeyChat address, not the wallet address.": {
    "zh": "请输入对方的 KeyChat 专用地址，而非钱包地址。",
    "ja": "ウォレットのアドレスではなく、KeyChat専用のアドレスを入力してください。"
  },
  "First connection requires both people online. Saved sessions can receive later.": {
    "zh": "首次连接需要双方在线；保存会话后可接收离线消息。",
    "ja": "初回は双方がオンラインである必要があります。保存済みの会話は後で受信できます。"
  },
  "Send invitation": {
    "zh": "发送邀请",
    "ja": "招待を送信"
  },
  "Make it yours": {
    "zh": "让这里更像你",
    "ja": "あなたらしくカスタマイズ"
  },
  "APPEARANCE": {
    "zh": "外观",
    "ja": "外観"
  },
  "Chat style": {
    "zh": "聊天风格",
    "ja": "チャットのスタイル"
  },
  "Language": {
    "zh": "语言",
    "ja": "言語"
  },
  "YOUR IDENTITY": {
    "zh": "你的身份",
    "ja": "あなたのID"
  },
  "Copy address": {
    "zh": "复制地址",
    "ja": "アドレスをコピー"
  },
  "Back up key": {
    "zh": "备份私钥",
    "ja": "鍵のバックアップ"
  },
  "NOTIFICATIONS": {
    "zh": "通知",
    "ja": "通知"
  },
  "Only “New invitation” is shown. No sender or message content.": {
    "zh": "通知仅显示“有新邀请”，不含发送者或消息内容。",
    "ja": "通知は「新しい招待」のみ。送信者や本文は含みません。"
  },
  "Enable notifications": {
    "zh": "启用通知",
    "ja": "通知を有効にする"
  },
  "Disable": {
    "zh": "关闭",
    "ja": "無効にする"
  },
  "Lock and sign out": {
    "zh": "锁定并退出",
    "ja": "ロックしてログアウト"
  },
  "Check that it is really them": {
    "zh": "确认对方就是对方",
    "ja": "本当に相手本人かを確認"
  },
  "Compare these six groups in person or over a trusted call. Both screens must match.": {
    "zh": "请当面或通过可信电话核对这六组数字，双方应完全一致。",
    "ja": "対面または信頼できる通話で6組の数字を照合してください。双方の画面が一致する必要があります。"
  },
  "A matching code verifies the chat identities, not a person's real-world identity.": {
    "zh": "安全码核对的是聊天身份，不代表对方的真实社会身份。",
    "ja": "コードはチャットIDを確認するもので、現実世界の身元を保証するものではありません。"
  },
  "A name just for you": {
    "zh": "只有你看到的名字",
    "ja": "あなただけの呼び名"
  },
  "Local nickname": {
    "zh": "本地备注昵称",
    "ja": "ローカルのニックネーム"
  },
  "Encrypted on this device. Never shared with the server.": {
    "zh": "加密保存在本机，不发送到服务器。",
    "ja": "端末に暗号化保存され、サーバーには送信されません。"
  },
  "Save": {
    "zh": "保存",
    "ja": "保存"
  },
  "Look up verified ENS name": {
    "zh": "查询并核验 ENS 名称",
    "ja": "検証済みのENS名を検索"
  },
  "In this conversation": {
    "zh": "当前会话成员",
    "ja": "この会話のメンバー"
  },
  "Keep this key safe": {
    "zh": "请妥善保管私钥",
    "ja": "この鍵を安全に保管"
  },
  "Anyone with this key can use your identity. Store it in a trusted password manager.": {
    "zh": "持有此私钥即可使用你的身份，请存入可信密码管理器。",
    "ja": "この鍵を持つ人はあなたのIDを使えます。信頼できるパスワードマネージャーに保管してください。"
  },
  "Forget this saved identity?": {
    "zh": "删除已保存的身份？",
    "ja": "保存したIDを削除しますか？"
  },
  "This removes the local vault and saved sessions. Make sure you have a backup.": {
    "zh": "将删除本地保险库和已保存的会话，请确保已有备份。",
    "ja": "ローカル保管庫と保存済みの会話を削除します。バックアップを確認してください。"
  },
  "Quick verification": {
    "zh": "快速验证",
    "ja": "簡単な認証"
  },
  "End call": {
    "zh": "结束通话",
    "ja": "通話を終了"
  },
  "Verification is not configured": {
    "zh": "尚未配置人机验证",
    "ja": "認証が設定されていません"
  },
  "Verification unavailable": {
    "zh": "验证服务暂不可用",
    "ja": "認証サービスを利用できません"
  },
  "Verification failed": {
    "zh": "验证失败",
    "ja": "認証に失敗しました"
  },
  "Verification expired": {
    "zh": "验证已过期",
    "ja": "認証の有効期限が切れました"
  },
  "Cancelled": {
    "zh": "已取消",
    "ja": "キャンセルしました"
  },
  "This identity is already open in another tab": {
    "zh": "此身份已在另一个标签页使用",
    "ja": "このIDは別のタブで使用中です"
  },
  "Disconnected": {
    "zh": "连接已断开",
    "ja": "接続が切断されました"
  },
  "Request timed out": {
    "zh": "请求超时",
    "ja": "リクエストがタイムアウトしました"
  },
  "Room policy changed": {
    "zh": "房间规则已变化，请重新核对",
    "ja": "ルーム設定が変わりました。確認してください"
  },
  "Missing session key; ask the sender to reconnect": {
    "zh": "缺少会话密钥，请发送方重新连接",
    "ja": "セッション鍵がありません。送信者に再接続を依頼してください"
  },
  "You were mentioned": {
    "zh": "有人 @ 了你",
    "ja": "メンションされました"
  },
  "Message too long": {
    "zh": "消息过长",
    "ja": "メッセージが長すぎます"
  },
  "Waiting for the other person": {
    "zh": "等待对方上线并建立加密连接",
    "ja": "相手の接続と暗号化の確立を待っています"
  },
  "Save your identity in a vault before enabling offline delivery": {
    "zh": "请先用口令或 Passkey 保存身份，再启用离线投递",
    "ja": "オフライン配信の前に、パスワードかパスキーでIDを保存してください"
  },
  "Choose another identity": {
    "zh": "请选择其他聊天身份",
    "ja": "別のIDを選択してください"
  },
  "Invitation delivered": {
    "zh": "邀请已送达",
    "ja": "招待を送信しました"
  },
  "Private notification sent": {
    "zh": "已发送隐私通知",
    "ja": "プライベート通知を送信しました"
  },
  "Recipient offline; notifications are not enabled": {
    "zh": "对方离线，且未启用通知",
    "ja": "相手はオフラインで通知が無効です"
  },
  "Private invitation": {
    "zh": "私聊邀请",
    "ja": "個人チャットへの招待"
  },
  "Accept": {
    "zh": "接受",
    "ja": "承諾"
  },
  "Dismiss": {
    "zh": "忽略",
    "ja": "閉じる"
  },
  "Offline delivery · 24h": {
    "zh": "离线投递 · 24 小时",
    "ja": "オフライン配信 · 24時間"
  },
  "Live only": {
    "zh": "仅实时转发",
    "ja": "リアルタイムのみ"
  },
  "Connecting…": {
    "zh": "正在连接…",
    "ja": "接続中…"
  },
  "End-to-end encrypted": {
    "zh": "端到端加密",
    "ja": "エンドツーエンド暗号化"
  },
  "Your conversation stays yours": {
    "zh": "你的对话，由你掌握",
    "ja": "会話はあなたたちだけのもの"
  },
  "Encrypted delivery for 24 hours. Keys stay on your device.": {
    "zh": "密文保留 24 小时用于离线投递，密钥留在本机。",
    "ja": "暗号文を24時間保持して配信。鍵は端末に残ります。"
  },
  "Messages are relayed live. Nothing is queued on the server.": {
    "zh": "消息仅实时转发，服务器不缓存聊天内容。",
    "ja": "メッセージはリアルタイムで中継され、サーバーに保存されません。"
  },
  "Encrypted attachment · expires in 24h": {
    "zh": "加密附件 · 24 小时后过期",
    "ja": "暗号化ファイル · 24時間で期限切れ"
  },
  "Sending…": {
    "zh": "发送中…",
    "ja": "送信中…"
  },
  "Verified": {
    "zh": "已验证",
    "ja": "検証済み"
  },
  "React": {
    "zh": "回应",
    "ja": "リアクション"
  },
  "is typing…": {
    "zh": "正在输入…",
    "ja": "が入力中…"
  },
  "You": {
    "zh": "我",
    "ja": "自分"
  },
  "Remove": {
    "zh": "移除",
    "ja": "削除"
  },
  "Unlock with Passkey": {
    "zh": "使用 Passkey 解锁",
    "ja": "パスキーでロック解除"
  },
  "Unlock saved identity": {
    "zh": "解锁已保存的身份",
    "ja": "保存したIDのロックを解除"
  },
  "Incoming video call": {
    "zh": "视频通话邀请",
    "ja": "ビデオ通話の着信"
  },
  "Incoming voice call": {
    "zh": "语音通话邀请",
    "ja": "音声通話の着信"
  },
  "Decline": {
    "zh": "拒绝",
    "ja": "拒否"
  },
  "Back up this private key before continuing.": {
    "zh": "请先备份这把私钥。",
    "ja": "続行する前に秘密鍵をバックアップしてください。"
  },
  "Set a local password and sign in to replace the old plaintext key": {
    "zh": "设置本地口令并登录，即可替换旧版明文私钥",
    "ja": "ローカルパスワードを設定してログインすると、旧形式の平文鍵を置き換えます"
  },
  "Wallet chat key ready. Choose local protection and sign in.": {
    "zh": "已生成钱包专用聊天私钥，请选择保存方式并登录。",
    "ja": "ウォレット専用のチャット鍵を生成しました。保護方法を選んでログインしてください。"
  },
  "Address copied": {
    "zh": "地址已复制",
    "ja": "アドレスをコピーしました"
  },
  "Encrypting attachment…": {
    "zh": "正在加密附件…",
    "ja": "ファイルを暗号化中…"
  },
  "No verified ENS name on Ethereum mainnet": {
    "zh": "未找到以太坊主网中可核验的 ENS 名称",
    "ja": "Ethereumメインネットで検証可能なENS名が見つかりません"
  },
  "Push notifications are unavailable": {
    "zh": "推送通知不可用或尚未配置",
    "ja": "プッシュ通知が未設定か利用できません"
  },
  "Notification permission not granted": {
    "zh": "未获得通知权限",
    "ja": "通知の許可がありません"
  },
  "Private invitation notifications enabled": {
    "zh": "已启用私聊邀请通知",
    "ja": "個人チャットの招待通知を有効にしました"
  },
  "Notifications disabled": {
    "zh": "通知已关闭",
    "ja": "通知を無効にしました"
  }
};
let language = 'en';
export function setLanguage(value) {
 language = value.startsWith('zh') ? 'zh' : value.startsWith('ja') ? 'ja' : 'en';
 localStorage.setItem('keychat.language',language); document.documentElement.lang = language === 'zh' ? 'zh-CN' : language;
 const select = document.querySelector('#language'); if (select) select.value = language;
}
export const t = key => messages[key]?.[language] || key;
export function localize() {
 for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
 for (const el of document.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
 for (const el of document.querySelectorAll('[data-i18n-title]')) { el.title = t(el.dataset.i18nTitle); el.setAttribute('aria-label',el.title); }
}
