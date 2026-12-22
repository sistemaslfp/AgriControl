<p class="mb-3"><a href="<?php echo site_url('auth'); ?>" class="btn btn-secondary"><i class="fa fa-arrow-left"></i> Volver a usuarios</a></p>

<h1><?php echo lang('create_user_heading');?></h1>
<p><?php echo lang('create_user_subheading');?></p>

<div id="infoMessage"><?php echo $message;?></div>

<?php echo form_open("auth/create_user");?>

      <?php
      if($identity_column!=='email') {
          echo '<p>';
          echo '<label for="identity">Usuario</label>';
          echo '<br />';
          echo form_error('identity');
          echo form_input($identity);
          echo '</p>';
      }
      ?>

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

      <p>
            <?php echo lang('create_user_email_label', 'email');?> <br />
            <?php echo form_input($email);?>
      </p>

      <p>
            <?php echo lang('create_user_phone_label', 'phone');?> <br />
            <?php echo form_input($phone);?>
      </p>

      <p>
            <?php echo lang('create_user_password_label', 'password');?> <br />
            <?php echo form_input($password);?>
      </p>

      <p>
            <?php echo lang('create_user_password_confirm_label', 'password_confirm');?> <br />
            <?php echo form_input($password_confirm);?>
      </p>


      <p><?php echo form_submit('submit', lang('create_user_submit_btn'));?></p>

<?php echo form_close();?>
