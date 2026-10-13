<p class="mb-3"><a href="<?php echo site_url($this->ion_auth->is_admin() ? 'auth' : '/'); ?>" class="btn btn-secondary"><i class="fa fa-arrow-left"></i> <?php echo $this->ion_auth->is_admin() ? 'Volver a usuarios' : 'Volver al inicio'; ?></a></p>

<h1><?php echo lang('edit_user_heading');?></h1>
<p><?php echo lang('edit_user_subheading');?></p>

<div id="infoMessage"><?php echo $message;?></div>

<?php echo form_open(uri_string());?>

      <p>
            <label>Usuario</label> <br />
            <strong><?php echo htmlspecialchars($user->username, ENT_QUOTES, 'UTF-8');?></strong>
      </p>

      <p>
            <?php echo lang('edit_user_phone_label', 'phone');?> <br />
            <?php echo form_input($phone);?>
      </p>

      <p>
            <?php echo lang('edit_user_password_label', 'password');?> <br />
            <?php echo form_input($password);?>
      </p>

      <p>
            <?php echo lang('edit_user_password_confirm_label', 'password_confirm');?><br />
            <?php echo form_input($password_confirm);?>
      </p>

      <?php if ($this->ion_auth->is_admin()): ?>

      <p>
            <label for="grupo">Rol</label> <br />
            <?php echo form_dropdown('grupo', $grupos, $grupo_actual, 'id="grupo"');?>
      </p>

      <p>
            <label for="fincas">Haciendas</label> <br />
            <?php echo form_multiselect('fincas[]', $fincas, $fincas_actuales, 'id="fincas" size="' . min(count($fincas), 6) . '"');?>
            <br /><small>Una o varias (Ctrl + clic). "Todas" deja ver todas las haciendas y anula el resto.
            El rol admin siempre es global. Quien tiene mas de una elige en la barra superior cual mira.</small>
      </p>

      <?php endif ?>

      <?php echo form_hidden('id', $user->id);?>
      <?php echo form_hidden($csrf); ?>

      <p><?php echo form_submit('submit', lang('edit_user_submit_btn'));?></p>

<?php echo form_close();?>
