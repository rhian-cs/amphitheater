# The tray's Add-site input (run by powershell.exe -Command from
# dialogs.rs; include_str! — static text, nothing to quote, no data
# crossing the process boundary). WinForms' own modal loop; the
# buttons' DialogResult closes the form, so there are no event
# handlers to wire. The entered URL rides stdout (UTF-8); Cancel or
# an empty box prints nothing.

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$form = New-Object System.Windows.Forms.Form
$form.Text = 'Amphitheater Audio Layer'
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.TopMost = $true
$form.ClientSize = New-Object System.Drawing.Size(420, 158)

$prompt = New-Object System.Windows.Forms.Label
$prompt.Text = "Paste the site's address — the full URL from the browser's address bar.`r`nExample: https://example.com"
$prompt.Location = New-Object System.Drawing.Point(12, 12)
$prompt.AutoSize = $true
$form.Controls.Add($prompt)

$url = New-Object System.Windows.Forms.TextBox
$url.Location = New-Object System.Drawing.Point(12, 68)
$url.Width = 396
$form.Controls.Add($url)

$ok = New-Object System.Windows.Forms.Button
$ok.Text = 'Add'
$ok.Size = New-Object System.Drawing.Size(75, 23)
$ok.Location = New-Object System.Drawing.Point(250, 110)
$ok.DialogResult = [System.Windows.Forms.DialogResult]::OK
$form.AcceptButton = $ok
$form.Controls.Add($ok)

$cancel = New-Object System.Windows.Forms.Button
$cancel.Text = 'Cancel'
$cancel.Size = New-Object System.Drawing.Size(75, 23)
$cancel.Location = New-Object System.Drawing.Point(333, 110)
$cancel.DialogResult = [System.Windows.Forms.DialogResult]::Cancel
$form.CancelButton = $cancel
$form.Controls.Add($cancel)

if ($form.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
    Write-Output $url.Text
}
